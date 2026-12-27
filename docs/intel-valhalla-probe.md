# Intel Mac routing feasibility

This is a manual test of Valhalla 3.9.3, separate from the normal Fieldbook build.
It uses the original graph for a short Denver drive and builds a second graph
from 16 synthetic intersections and 8 streets. It never runs the national builder.
The production graph must include downtown Denver.

## Reproduce the check

Install the Python package `osmium` (tested with 4.4.0) in a test environment.
On an Apple silicon Mac with Rosetta, supply the original graph folder and
three executables. Check their architectures with `file` first.

```sh
python3 tests/intel_valhalla_probe.py \
  /Volumes/Fieldbook/Archives/Maps/roads \
  /Volumes/Fieldbook/Fieldbook.app/Contents/Resources/app/core/runtime/roads/router \
  /path/to/intel/valhalla_service /path/to/intel/valhalla_build_tiles
```

The test uses a temporary working directory and a copy of the routing config.
It checks route length, encoded geometry, nearby road IDs and matched edge
attributes. A mismatch needs inspection before accepting the Intel runtime.

## Build notes

The [PyPI source archive](https://pypi.org/project/pyvalhalla/3.9.3/#files)
has SHA-256 `24a593d1b427e33c60e9a41d80ab8d480302086a93b6626f9bf5997f99f8b4ab`.
This test used Apple Clang 21, native CMake 3.31.6 and Ninja, with an isolated
conda-forge osx-64 dependency prefix. Key versions were Boost 1.93.0,
libprotobuf 5.29.3, libspatialite 5.1.0, GEOS 3.15.1 and LuaJIT 2.1.1744318430.
Only the configure-time check for spatialite and spatialite_tool executables
was omitted in the temporary source tree. Neither CLI is used by these two
targets. The SpatiaLite library is still linked. This does not test generating
administrative or time zone databases.

Set CMAKE_PREFIX_PATH and SQLITE_ROOT to the Intel dependency prefix,
PKG_CONFIG_PATH to its lib/pkgconfig directory, and include its bin directory
after the native build tools on PATH. Configure from outside the extracted
source directory. The LuaJIT linker options must target Intel even when CMake
itself runs on Apple silicon.

```sh
cmake -S src -B native -G Ninja -DCMAKE_OSX_ARCHITECTURES=x86_64 \
  -DCMAKE_OSX_DEPLOYMENT_TARGET=13.5 -DCMAKE_BUILD_TYPE=Release \
  -DCMAKE_CXX_FLAGS_RELEASE="-O0 -DNDEBUG" -DCMAKE_C_FLAGS_RELEASE="-O0 -DNDEBUG" \
  -DCMAKE_EXE_LINKER_FLAGS="-Wl,-pagezero_size,10000,-image_base,100000000" \
  -DENABLE_HTTP=OFF -DENABLE_SERVICES=OFF -DENABLE_TESTS=OFF \
  -DENABLE_GEOTIFF=OFF -DENABLE_PYTHON_BINDINGS=OFF -DENABLE_SINGLE_FILES_WERROR=OFF
ninja -C native -j4 valhalla_service valhalla_build_tiles
```

## Results on the M2

Both executables were thin x86_64 Mach-O files targeting macOS 13.5. For the
relocation test, copy the non-system dynamic library dependencies recursively
alongside the two binaries. Remove absolute build and environment rpaths,
add `@executable_path` to both executables, then ad hoc sign and verify the
copies. The test set totaled about 123 MiB and included 120 libraries.
All supported x86_64 and declared minimum macOS versions of 11.0 or earlier.
These are local feasibility artifacts, not a distribution package.

| Graph | Distance | Matched edges | Intel vs Apple silicon |
| --- | ---: | ---: | --- |
| Existing Denver tiles | 796 m | 27 | Exact match for all checked fields |
| Synthetic Intel-built grid | 1,181 m | 7 | Exact match for all checked fields |

Repeated runs passed on macOS 26.5.1 under Rosetta. The first translated
startup took tens of seconds. Two subsequent single-point lookups each took
about two seconds with this unoptimized build. Recheck startup and the
application's short lookup and trace timeouts with optimized binaries.
The linker warned that PIE ignores the requested image base. The grid build
still succeeded. Native Ventura compatibility, fresh config generation,
national builds, final app signing and launch on exFAT remain unverified.
