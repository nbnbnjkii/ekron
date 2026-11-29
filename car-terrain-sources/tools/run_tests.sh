#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")/.."
mkdir -p build
for name in car_traversal car_yaw object_dynamics contact_energy contact_system multi_contact freeze_edge broadphase_safety; do
  "${CXX:-g++}" -std=c++17 -O2 -Wall -Wextra -Werror -pedantic -UNDEBUG "tests/native/${name}_test.cpp" -o "build/${name}_test"
  "./build/${name}_test"
done
