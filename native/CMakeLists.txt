cmake_minimum_required(VERSION 3.20)
project(bawk LANGUAGES C CXX)

if(NOT EXISTS "${LLAMA_SOURCE}/include/llama.h")
  message(FATAL_ERROR "Set LLAMA_SOURCE to the llama.cpp b13171 source tree")
endif()

# Compile only the CPU library and our pipe adapter. Never fetch anything.
set(BUILD_SHARED_LIBS OFF)
set(FETCHCONTENT_FULLY_DISCONNECTED ON)
foreach(option IN ITEMS LLAMA_BUILD_COMMON LLAMA_BUILD_TESTS LLAMA_BUILD_TOOLS
    LLAMA_BUILD_EXAMPLES LLAMA_BUILD_SERVER LLAMA_BUILD_APP LLAMA_BUILD_UI
    LLAMA_OPENSSL LLAMA_SUBPROCESS LLAMA_CONNECT GGML_NATIVE GGML_METAL
    GGML_CPU_REPACK GGML_RPC GGML_OPENMP GGML_BLAS GGML_BACKEND_DL GGML_CCACHE)
  set(${option} OFF CACHE BOOL "" FORCE)
endforeach()
set(LLAMA_BUILD_NUMBER 13171)
set(LLAMA_BUILD_COMMIT 88405c1af)
# Keep machine-specific source paths out of assertions and diagnostics.
if(CMAKE_CXX_COMPILER_ID MATCHES "Clang|GNU")
  add_compile_options(
    "-ffile-prefix-map=${LLAMA_SOURCE}=llama.cpp"
    "-ffile-prefix-map=${CMAKE_CURRENT_SOURCE_DIR}=bawk"
    "-ffile-prefix-map=${CMAKE_CURRENT_BINARY_DIR}=build")
endif()
add_subdirectory("${LLAMA_SOURCE}" upstream EXCLUDE_FROM_ALL)
add_executable(flock flock.cpp)
target_compile_features(flock PRIVATE cxx_std_17)
target_link_libraries(flock PRIVATE llama)
if(APPLE)
  target_link_options(flock PRIVATE -Wl,-dead_strip)
elseif(UNIX)
  target_link_options(flock PRIVATE -Wl,--gc-sections)
endif()
