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
        core = (app/'x64' if arch=='x64' else app)/'core'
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
    default = home.parent if packaged else home/'.build/kit'
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--kit',type=Path,default=default)
    parser.add_argument('action',nargs='?',choices=['copy','plan','check','build','smoke'])
    parser.add_argument('paths',nargs='*',type=Path,metavar='PATH')
    parser.add_argument('--data-only',action='store_true',help='Smoke-test data generation without copying binaries')
    parser.add_argument('--resume',action='store_true',help='Resume this kit’s unfinished data build')
    parser.add_argument('--dry-run',action='store_true',help='Inspect a copy without writing it')
    # Earlier Prepare launchers accepted SOURCE DESTINATION without "copy".
    if argv and not argv[0].startswith('-') and argv[0] not in ('copy','plan','check','build','smoke'):
        argv = ['copy',*argv]
    args = parser.parse_intermixed_args(argv)
    if args.data_only and args.action!='smoke':
        parser.error('--data-only requires smoke')
    system, arch = host(platform.system(),platform.machine(),os.environ)
    kit = args.kit.resolve(strict=True)
    tools = kit/'Prepare Fieldbook'
    binaries = runtime(kit,system,arch)
    if not packaged or Path(sys.executable).resolve() != binaries['python'].resolve():
        return subprocess.call([binaries['python'],'-IB',tools/'init.py',*argv])
    print(f'Fieldbook · {system} {arch}',flush=True)
    if not args.action:
        answer = input('Copy an existing library [C] or build from sources [B]? ').strip().upper()
        if answer not in ('','B','C'):
            parser.error('Choose B or C')
        args.action = 'build' if answer=='B' else 'copy'
        if args.action=='build':
            value = input('Empty destination drive path (blank cancels): ').strip().strip('"')
            if not value or input('Large online build. Type BUILD to start: ')!='BUILD':
                return 0
            args.paths = [Path(value)]
    if args.action=='copy':
        if args.resume:
            parser.error('Repeat a copy to resume it')
        sys.argv = [str(tools/'prepare-drive.py'),*map(str,args.paths),'--kit',str(kit)]
        if args.dry_run:
            sys.argv.append('--dry-run')
        runpy.run_path(sys.argv[0],run_name='__main__')
        return 0
    if args.dry_run:
        parser.error('Use plan to inspect a build')
    if len(args.paths) != int(args.action in ('build','smoke')):
        parser.error('build and smoke require one destination. plan and check take none.')
    src = tools/'source'
    sys.path.insert(0,str(src/'scripts'))
    from initialize import initialize
    initialize(kit, binaries, 'win-x64' if system=='win' else f'{system}-{arch}', args)
    return 0


if __name__=='__main__':
    raise SystemExit(main(sys.argv[1:]))
