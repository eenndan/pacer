# Spike (a): the C++ core (pacer/{datatypes,geometry,gps-source,laps} + gpmf-parser) built
# UNCHANGED for the host (clang) or wasm32 (emcmake), plus driver.cpp. Everything end to end: repro.sh.
cmake_minimum_required(VERSION 3.28)
project(pacer_wasm_spike LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 23)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_SCAN_FOR_MODULES OFF)  # C++23 + Ninja would run the host clang-scan-deps on emcc TUs

set(REPO "${CMAKE_CURRENT_SOURCE_DIR}/../../..")

# Extra compile flags for the whole tree (e.g. -ffp-contract=off, -msimd128), so a build can
# vary them without touching the core's own CMake.
set(SPIKE_FLAGS "" CACHE STRING "extra C/C++ compile flags for every target")
separate_arguments(_spike_flags UNIX_COMMAND "${SPIKE_FLAGS}")
add_compile_options(${_spike_flags})

# gpmf (as 3rdparty/CMakeLists.txt, minus nanobind)
set(G "${REPO}/3rdparty/gpmf-parser")
add_library(gpmf STATIC ${G}/GPMF_parser.c ${G}/GPMF_utils.c ${G}/demo/GPMF_mp4reader.c
                        ${G}/demo/GPMF_print.c)
target_include_directories(gpmf PUBLIC ${G})
add_library(gpmf::gpmf ALIAS gpmf)

add_subdirectory(${REPO}/pacer ${CMAKE_BINARY_DIR}/pacer)

add_executable(driver driver.cpp)
target_link_libraries(driver PRIVATE pacer::laps pacer::gps-source)

if(EMSCRIPTEN)
  # NODERAWFS: the driver reads/writes the host filesystem under Node directly (spike only; a
  # browser build would mount the user's File via WORKERFS instead — see repro.sh).
  set(SPIKE_LINK_FLAGS "-sNODERAWFS=1 -sALLOW_MEMORY_GROWTH=1 -sEXIT_RUNTIME=1" CACHE STRING "")
  separate_arguments(_spike_link UNIX_COMMAND "${SPIKE_LINK_FLAGS}")
  target_link_options(driver PRIVATE ${_spike_link})
endif()

# EXPERIMENT (-DSPIKE_MUSL_LIBM=ON, native only): link musl's cos/sin/atan2 — the very sources
# Emscripten's libc compiles into the .wasm — into the host driver, so both builds run the same
# libm. Symbols in the executable win over libSystem's at static link time; -fno-builtin-* keeps
# Apple clang from fusing sin+cos into __sincos_stret, which would bypass them.
option(SPIKE_MUSL_LIBM "native: use musl's cos/sin/atan2 (from \$EMSDK) instead of Apple libm" OFF)
if(SPIKE_MUSL_LIBM AND NOT EMSCRIPTEN)
  set(MUSL "$ENV{EMSDK}/upstream/emscripten/system/lib/libc/musl/src")
  set(_m "")
  foreach(f cos sin atan2 atan __cos __sin __rem_pio2 __rem_pio2_large)
    list(APPEND _m "${MUSL}/math/${f}.c")
  endforeach()
  add_library(musl_trig STATIC ${_m})
  target_include_directories(musl_trig PRIVATE ${CMAKE_CURRENT_SOURCE_DIR}/portable_libm/shim ${MUSL}/internal)
  target_compile_options(musl_trig PRIVATE -w -ffp-contract=off -fno-builtin "-Dhidden=__attribute__((visibility(\"hidden\")))")
  target_link_libraries(driver PRIVATE musl_trig)
  foreach(t pacer_geometry pacer_laps pacer_gps-source driver)
    target_compile_options(${t} PRIVATE -fno-builtin-sin -fno-builtin-cos -fno-builtin-atan2)
  endforeach()
  # force the objects in (a static archive member is only pulled for an undefined symbol, and
  # libSystem would satisfy cos/sin/atan2 first otherwise)
  target_link_options(driver PRIVATE -Wl,-force_load,$<TARGET_FILE:musl_trig>)
endif()

# The size probe: api.cpp as a browser-shaped module (no main, FS kept for fopen).
if(EMSCRIPTEN)
  add_executable(core_api api.cpp)
  target_link_libraries(core_api PRIVATE pacer::laps pacer::gps-source)
  set(SPIKE_API_LINK_FLAGS "--no-entry -sMODULARIZE=1 -sEXPORT_ES6=1 -sALLOW_MEMORY_GROWTH=1 -sEXPORTED_FUNCTIONS=_malloc,_free" CACHE STRING "")
  separate_arguments(_api_link UNIX_COMMAND "${SPIKE_API_LINK_FLAGS} ${SPIKE_FLAGS}")
  target_link_options(core_api PRIVATE ${_api_link})
endif()
