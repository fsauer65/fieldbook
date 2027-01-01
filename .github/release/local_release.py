"""Owner-operated macOS release. GitHub Actions only builds test artifacts."""
import argparse
import json
import os
from pathlib import Path
import plistlib
import re
import runpy
import shutil
import subprocess
import sys
import tempfile
import zipfile

from changes import ROOT, git, release
from apple_runner import check_apple, GATE, NAME
from candidate import layout, preview_tag
from publish import REPO, PIN, STABLE, check_source, publish

TEAM = '9BADX7984Y'
MAC = 'mac-universal.zip'
TARGETS = ('mac-arm64','mac-x64','win-x64','win-arm64','linux-x64','linux-arm64')
REQUIREMENT = ('=anchor apple generic and certificate leaf[subject.OU] = "' + TEAM +
               '" and certificate leaf[field.1.2.840.113635.100.6.1.13] exists')


def command(*args):
    subprocess.run(args, check=True, cwd=ROOT)


def api(path):
    return json.loads(subprocess.check_output(['gh','api',path],cwd=ROOT))


def identity():
    output = subprocess.check_output(['security','find-identity','-v','-p','codesigning'],text=True)
    matches = re.findall(r'([0-9A-F]{40}) "Developer ID Application: [^"]+ \('+TEAM+r'\)"',output)
    if len(matches)!=1:
        raise ValueError('Expected one valid Developer ID Application identity for team '+TEAM)
    return matches[0]


def local_only():
    if sys.platform!='darwin' or os.environ.get('CI') or os.environ.get('GITHUB_ACTIONS'):
        raise ValueError('Release only from the owner’s Mac, outside CI.')
    if not sys.stdin.isatty():
        raise ValueError('Run this interactively in Terminal.')
    if not shutil.which('gh') and (ROOT/'.build/pr-tools/gh').is_file():
        command('codesign','--verify','--strict','-R',
                '=anchor apple generic and certificate leaf[subject.OU] = "VEKTX9H2N7" and identifier "gh"',
                ROOT/'.build/pr-tools/gh')
        os.environ['PATH'] += os.pathsep + str(ROOT/'.build/pr-tools')
    if not shutil.which('gh'):
        raise ValueError('Install GitHub CLI from https://cli.github.com and run gh auth login.')
    if os.environ.get('GH_HOST','github.com')!='github.com':
        raise ValueError('Expected github.com')
    for tool in ('notarytool','stapler'):
        command('xcrun','--find',tool)
    if api('user')['login'].lower()!=REPO.split('/')[0]:
        raise ValueError('Sign in to GitHub CLI as the repository owner.')
    for flag in ([],['--push']):
        url = git('remote','get-url',*flag,'origin').decode().strip().removesuffix('.git')
        if url not in ('https://github.com/'+REPO,'git@github.com:'+REPO):
            raise ValueError('Unexpected origin URL')
    if git('branch','--show-current').strip()!=b'main' or git('status','--porcelain').strip():
        raise ValueError('Start from a clean main checkout.')
    return identity()


def candidate_info(run_id, source):
    base = f'repos/{REPO}/actions/runs/{run_id}'
    run = api(base)
    if (run['path']!='.github/workflows/runtime.yml' or run['head_branch']!='main'
            or run['head_repository']['full_name']!=REPO or run['head_sha']!=source
            or run['event'] not in ('push','workflow_dispatch') or run['conclusion'] not in ('success','failure')):
        raise ValueError('Expected a successful runtime workflow on this exact main commit.')
    jobs = api(base+'/jobs?per_page=100')['jobs']
    native = check_apple(jobs, REPO, api)
    if (not any(j['name']==GATE and j['conclusion']=='success' for j in jobs)
            or any(j['conclusion']!='success' for j in jobs if j['name']!=NAME)
            or (native and run['conclusion']!='success')):
        raise ValueError('The required workflow checks did not pass')
    targets = TARGETS if native else TARGETS[1:]
    tested = [j for j in jobs if j['conclusion']=='success' and any(
        s['name']=='Test candidate with synthetic data' and s['conclusion']=='success'
        for s in j.get('steps',[]))]
    if len(tested)!=len(targets) or any(
            sum(target in job['name'] for job in tested)!=1 for target in targets):
        raise ValueError('All required candidate tests must pass. Run the workflow with rehearse enabled.')
    artifacts = api(base+'/artifacts?per_page=100')['artifacts']
    matches = [a for a in artifacts if re.fullmatch(f'runtime-{run_id}-[0-9]+',a['name'])
               and not a['expired'] and (a.get('workflow_run') or {}).get('head_sha',source)==source]
    if len(matches)!=1 or not re.fullmatch('sha256:[a-f0-9]{64}',matches[0].get('digest') or ''):
        raise ValueError('Expected one unexpired candidate with a GitHub digest. Start a fresh run.')
    return matches[0]


def download(artifact, folder, run_id):
    bundle = folder/'artifact.zip'
    path = f"repos/{REPO}/actions/artifacts/{artifact['id']}/zip"
    with bundle.open('xb') as output:
        subprocess.run(['gh','api',path],stdout=output,check=True)
    if 'sha256:'+release.sha(bundle)!=artifact['digest']:
        raise ValueError('GitHub artifact digest mismatch')
    with zipfile.ZipFile(bundle) as archive:
        if sorted(archive.namelist())!=sorted([*release.PARTS,'manifest.json']):
            raise ValueError('Unexpected artifact contents')
        for item in archive.infolist():
            if item.file_size >= (65536 if item.filename=='manifest.json' else release.LIMIT):
                raise ValueError('Oversized artifact member')
            with archive.open(item) as src, (folder/item.filename).open('xb') as dest:
                shutil.copyfileobj(src,dest,release.BLOCK)
    bundle.unlink()
    pin = folder/'manifest.json'
    meta = json.loads(pin.read_text())
    if (meta['tag']!=preview_tag(run_id) or
            meta['requirements']!=json.loads((ROOT/'scripts/runtime-data.json').read_text())):
        raise ValueError('Candidate version or data rules differ from the checkout')
    return release.install(pin, folder/'unpacked', folder)


def macho(file):
    # Mach-O and universal binaries, excluding the Java class magic collision.
    with file.open('rb') as stream:
        head = stream.read(16)
    if len(head)!=16:
        return False
    if head[:4] in (bytes.fromhex('cafebabe'),bytes.fromhex('cafebabf')):
        return 0<int.from_bytes(head[4:8],'big')<=32
    return (head[:4] in (bytes.fromhex('cffaedfe'),bytes.fromhex('cefaedfe')) and
            int.from_bytes(head[12:16],'little') in (2,6,8))


def sign_kit(kit, signer, temp):
    app = kit/'Fieldbook.app'
    intel = kit/'Runtime/mac-x64'
    frameworks = app/'Contents/Frameworks'
    entitlements = temp/'app.plist'
    jit = temp/'jit.plist'
    jit.write_bytes(plistlib.dumps({'com.apple.security.cs.allow-jit':True}))
    entitlements.write_bytes(plistlib.dumps({'com.apple.security.cs.allow-jit':True,
                                            'com.apple.security.device.audio-input':True}))
    def sign(path, rights=None):
        options = ['--entitlements',rights] if rights else []
        command('codesign','--force','--timestamp','--options','runtime','--sign',signer,*options,path)
    # Seal loose helpers first. Changing Intel bytes invalidates the signed inventory.
    for tree in (intel,app):
        for file in sorted(tree.rglob('*')):
            if file.is_file() and macho(file):
                sign(file, jit if file.name=='node' else None)
    runpy.run_path(str(ROOT/'scripts/universal-mac.py'))['seal_runtime'](app)
    bundles = [p for p in frameworks.rglob('*') if p.is_dir() and p.suffix in ('.app','.framework','.xpc')]
    for bundle in sorted(bundles,key=lambda p:len(p.parts),reverse=True):
        sign(bundle,jit if bundle.suffix=='.app' else None)
    sign(app,entitlements)
    command('codesign','--verify','--strict','--deep','--all-architectures','-R',REQUIREMENT,app)


def notarize(kit, temp, profile):
    # Submit both architectures, including the Intel runtime outside the app.
    submission = temp/'submission'
    submission.mkdir()
    release.archive(kit,submission,MAC)
    output = subprocess.check_output(['xcrun','notarytool','submit',str(submission/MAC),
              '--keychain-profile',profile,'--wait','--output-format','json'])
    receipt = json.loads(output)
    if receipt['status']!='Accepted':
        raise ValueError(f"Apple returned {receipt['status']}. Inspect xcrun notarytool log {receipt['id']} --keychain-profile {profile}")
    command('xcrun','stapler','staple',kit/'Fieldbook.app')
    return receipt['id']


def verify_signed(kit):
    from runtime_update import verify_mac
    app = kit/'Fieldbook.app'
    verify_mac(kit)
    command('xcrun','stapler','validate',app)
    command('spctl','--assess','--type','execute',app)
    for file in (kit/'Runtime/mac-x64').rglob('*'):
        if file.is_file() and macho(file):
            command('codesign','--verify','--strict','-R',REQUIREMENT,file)


def prepare(artifact, run_id, source, tag, signer, profile, store):
    output = store/'release'
    if not output.exists():
        if shutil.disk_usage(store).free < 16*1024**3:
            raise ValueError('Allow at least 16 GiB free to sign and repackage the universal runtime.')
        with tempfile.TemporaryDirectory(dir=store) as work:
            temp = Path(work)
            kit = download(artifact,temp,run_id)
            sign_kit(kit,signer,temp)
            ticket = notarize(kit,temp,profile)
            verify_signed(kit)
            release.PREP['write_manifest'](kit)
            built = temp/'signed'
            release.package(kit,built,tag)
            pin = built/'manifest.json'
            manifest = json.loads(pin.read_text())
            manifest.update(layout_sha256=layout(built),source=source,candidate_sha256=artifact['digest'],
                            apple_team=TEAM,notarization_id=ticket)
            pin.write_text(json.dumps(manifest,indent=2,sort_keys=True)+'\n')
            built.rename(output)
    pin = output/'manifest.json'
    meta = json.loads(pin.read_text())
    if (meta['source']!=source or meta['candidate_sha256']!=artifact['digest'] or
            meta['tag']!=tag or meta['apple_team']!=TEAM or not meta['notarization_id']):
        raise ValueError('Saved signed files differ from the requested candidate')
    # Check the exact bytes a fresh installation receives, including the stapled ticket.
    with tempfile.TemporaryDirectory(dir=store) as check:
        kit = release.install(pin,Path(check),output)
        verify_signed(kit)
        if json.loads((kit/release.STAMP).read_text())['tag']!=tag:
            raise ValueError('Installed tag mismatch')
    return output


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('run_id',type=int,help='Successful main runtime workflow run ID')
    parser.add_argument('--stable',metavar='X.Y.Z',help='Publish a stable version instead of a preview')
    parser.add_argument('--profile',default='Fieldbook',help='Local notarytool Keychain profile')
    parser.add_argument('--publish',action='store_true',help='Prompt to sign, notarize and publish')
    args = parser.parse_args()
    if args.stable and not re.fullmatch(r'(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)',args.stable):
        parser.error('Expected a stable version like 1.0.0')
    signer = local_only()
    source = git('rev-parse','HEAD').decode().strip()
    check_source(source)
    artifact = candidate_info(args.run_id,source)
    tag = 'runtime-v'+args.stable if args.stable else preview_tag(args.run_id)
    previous = json.loads((ROOT/(STABLE if args.stable else PIN)).read_text())
    from runtime_update import version
    if previous and version(tag)<=version(previous['tag']):
        raise ValueError('Release must advance the selected channel')
    print(f"{REPO} at {source}\n{tag} from {artifact['name']}\nSigning identity {signer}")
    if not args.publish:
        print('Preflight only. Repeat with --publish to sign locally and release.')
        return
    if input('Type the exact tag to authorize signing, Apple notarization and publication: ').strip()!=tag:
        raise ValueError('Cancelled')
    store = ROOT/'.build/owner-releases'/source/tag
    store.mkdir(parents=True,exist_ok=True)
    check_source(source)
    output = prepare(artifact,args.run_id,source,tag,signer,args.profile,store)
    publish(source,output,tag,bool(args.stable))


if __name__=='__main__':
    try:
        main()
    except (OSError,ValueError,KeyError,subprocess.CalledProcessError) as error:
        sys.exit(str(error))
