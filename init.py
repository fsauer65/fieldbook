"""Portable Fieldbook initialization. Developer packaging is separate from library preparation."""
import argparse
import os
from pathlib import Path
import platform
import runpy
import subprocess
import sys


def host(system, cpu, env):
    systems = {'Darwin':'mac','Windows':'win','Linux':'linux'}
    if system not in systems:
        raise ValueError(f'Unsupported system {system}')
    if system == 'Windows':
        cpu = env.get('PROCESSOR_ARCHITEW6432') or env.get('PROCESSOR_ARCHITECTURE') or cpu
        if 'ARM' in env.get('PROCESSOR_IDENTIFIER','').upper():
            cpu = 'ARM64'
    arch = {'arm64':'arm64','aarch64':'arm64','x86_64':'x64','amd64':'x64'}.get(cpu.lower())
    if not arch:
        raise ValueError(f'Unsupported processor {cpu}')
    return systems[system], arch


def runtime(kit, system, arch):
    if system == 'mac':
        app = kit/'Fieldbook.app/Contents/Resources/app'
        if arch == 'x64':
            # Pinned older releases bundled the Intel core inside the app.
            legacy = app/'x64'
            app = legacy if legacy.is_dir() and not (app/'mac-x64.json').exists() else kit/'Runtime/mac-x64/resources/app'
        core = app/'core'
    else:
        core = kit/'Runtime'/f'{system}-{arch}'/'resources/app/core'
    win = system == 'win'
    roads = core/'runtime/roads'
    return dict(core=core, python=core/'runtime/reader'/('python.exe' if win else 'bin/python-import' if (system,arch)==('mac','arm64') else 'bin/python3'),
                node=core/('node.exe' if win else 'node'),
                builder=roads/('valhalla_build_tiles.exe' if win else 'valhalla_build_tiles'),
                router=roads/('valhalla_service.exe' if win else 'router'))


def main(argv):
    home = Path(__file__).resolve().parent
    packaged = (home/'prepare-drive.py').is_file()
    default = home.parent if packaged else None
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group()
    source.add_argument('--kit',type=Path,default=default,help='Use an existing trusted universal kit')
    if not packaged:
        parser.add_argument('--stable',action='store_true',help='Prepare the stable runtime when available')
        source.add_argument('--release-dir',type=Path,help='Read pinned release archives from a local folder')

    parser.add_argument('action',nargs='?',choices=['copy','plan','check','build','smoke'])
    parser.add_argument('paths',nargs='*',type=Path,metavar='PATH')
    parser.add_argument('--jobs',type=int,choices=range(1,7),default=4,
                        help='Maximum concurrent full-build stages (default 4, use 1 for serial)')
    parser.add_argument('--data-only',action='store_true',help='Smoke-test data generation without copying binaries')
    parser.add_argument('--resume',action='store_true',help='Resume this kit’s unfinished data build')
    parser.add_argument('--in-place',action='store_true',help='Build on the existing runtime drive without copying the apps')
    parser.add_argument('--dry-run',action='store_true',help='Inspect a copy without writing it')
    # Earlier Prepare launchers accepted SOURCE DESTINATION without "copy".
    if argv and not argv[0].startswith('-') and argv[0] not in ('copy','plan','check','build','smoke'):
        argv = ['copy',*argv]
    args = parser.parse_intermixed_args(argv)
    if args.data_only and args.action!='smoke':
        parser.error('--data-only requires smoke')
    if args.in_place:
        if args.action not in ('build','smoke') or args.paths or args.kit is None or args.data_only:
            parser.error('Use build or smoke --in-place with the bundled installer or an explicit --kit and no destination')
    elif args.action in ('build','smoke') and len(args.paths)!=1:
        parser.error('build and smoke require one destination')
    if args.action in ('plan','check') and args.paths:
        parser.error('plan and check take no paths')
    if args.resume and args.action not in ('build','smoke'):
        parser.error('Use --resume with build or smoke. Repeat a copy to resume it.')
    if args.dry_run and args.action!='copy':
        parser.error('Use --dry-run with copy, or plan to inspect a build')
    system, arch = host(platform.system(),platform.machine(),os.environ)
    if getattr(args, 'stable', False) and args.kit is not None:
        parser.error('Choose either --stable or --kit')
    if args.kit is None:
        bootstrap = runpy.run_path(str(home/'scripts/runtime_release.py'))['install']
        try:
            pin = home/('runtime-stable.json' if args.stable else 'runtime-release.json')
            if args.stable and pin.read_text().strip() == 'null':
                parser.exit(1,'No stable runtime has been published yet.\n')
            args.kit = bootstrap(pin,home/'.build/releases',args.release_dir)
        except (OSError, ValueError, RuntimeError) as error:
            parser.exit(1,f'Cannot prepare the universal runtime. {error}\n')
    kit = args.kit.resolve(strict=True)
    tools = kit/'Prepare Fieldbook'
    binaries = runtime(kit,system,arch)
    if Path(sys.executable).resolve() != binaries['python'].resolve():
        forwarded = [args.action] if args.action else []
        forwarded.extend(map(str,args.paths))
        for flag in ('data_only','resume','dry_run','in_place'):
            if getattr(args,flag):
                forwarded.append('--'+flag.replace('_','-'))
        # Use the checkout's scheduler even when the pinned desktop release predates it.
        if not packaged or kit != default:
            forwarded.extend(['--kit',str(kit)])
        return subprocess.call([binaries['python'],'-IB',home/'init.py','--jobs',str(args.jobs),*forwarded])
    print(f'Fieldbook · {system} {arch}',flush=True)
    if not args.action:
        has_library = (kit/'Archives').is_dir()
        local = packaged and kit == default and not has_library
        if local:
            args.resume = (kit/'.fieldbook-init/build.json').is_file()
            print('[L] Resume library on this drive' if args.resume else '[L] Build library on this drive')
        if has_library:
            print('[C] Copy this library')
        print('[B] Build library on a separate empty drive')
        print('[S] Create a small offline sample on a separate empty drive')
        answer = input('Choose an option (blank cancels): ').strip().upper()
        if not answer:
            return 0
        if answer not in ('B','S') and not (has_library and answer=='C') and not (local and answer=='L'):
            parser.error('Choose one of the listed actions')
        args.action = {'L':'build','B':'build','S':'smoke','C':'copy'}[answer]
        args.in_place = answer=='L'
        args.resume = args.in_place and args.resume
        if args.in_place:
            print(f'Library destination: {kit}')
            if input('Large online build. Type BUILD to continue: ')!='BUILD':
                return 0
        elif args.action in ('build','smoke'):
            value = input('Empty destination drive path (blank cancels): ').strip().strip('"')
            if not value or (args.action=='build' and input('Large online build. Type BUILD to start: ')!='BUILD'):
                return 0
            args.paths = [Path(value)]
    if args.in_place:
        args.paths = [kit]
    if args.action=='copy':
        # A pinned runtime may predate the checkout's copy exclusions.
        copier = tools/'prepare-drive.py' if packaged else home/'scripts/prepare-drive.py'
        sys.argv = [str(copier),*map(str,args.paths),'--kit',str(kit)]
        if args.dry_run:
            sys.argv.append('--dry-run')
        runpy.run_path(sys.argv[0],run_name='__main__')
        return 0
    src = tools/'source' if packaged else home
    sys.path.insert(0,str(src/'scripts'))
    from initialize import initialize
    initialize(kit, binaries, 'win-x64' if system=='win' else f'{system}-{arch}', args)
    return 0


if __name__=='__main__':
    raise SystemExit(main(sys.argv[1:]))
