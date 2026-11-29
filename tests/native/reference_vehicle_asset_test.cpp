#include "../../sys/android/app/src/main/cpp/GltfScene.h"
#include <fstream>
#include <cassert>
#include <iostream>
int main(){
 auto read=[](const std::string&p,std::vector<unsigned char>&out){std::ifstream f(p,std::ios::binary);if(!f)return false;out.assign(std::istreambuf_iterator<char>(f),{});return true;};
 city::Scene uaz;city::LoadOptions tyreOptions;tyreOptions.level=false;tyreOptions.buildPhysics=false;tyreOptions.targetExtent=4.025f;tyreOptions.yaw=1.57079632679f;tyreOptions.animateVehicleWheels=true;std::string tyreLog;
 assert(uaz.load("sys/android/app/src/main/assets/models/uaz_469_1973_classic.glb",read,tyreLog,tyreOptions));
 std::array<size_t,4> counts{};
 for(const auto &batch:uaz.batches)if(batch.wheel>=0){assert(batch.wheel<4);counts[batch.wheel]+=batch.vertices.size()/3;}
 for(int i=0;i<4;i++){physics::Bounds bounds;
  for(const auto &batch:uaz.batches)if(batch.wheel==i)for(const auto &v:batch.vertices)bounds.add({v.x,v.y,v.z});
  assert(bounds.hi.x-bounds.lo.x<.8f&&bounds.hi.y-bounds.lo.y<.8f); // Spare stays rigid.
 }
 for(auto count:counts){assert(count>100);std::cout<<"UAZ tyre triangles "<<count<<"\n";}
 city::Scene scene;city::LoadOptions options;options.level=false;options.buildPhysics=false;options.targetExtent=4.025f;std::string log;
 assert(scene.load("sys/android/app/src/main/assets/models/reference_offroad_469.glb",read,log,options));
 size_t triangles=0;for(const auto &b:scene.batches)triangles+=b.vertices.size()/3;
 assert(triangles>1000&&scene.images.size()>=3);
 assert(std::abs(scene.maximum[0]-scene.minimum[0]-4.025f)<.001f);
 assert(scene.maximum[1]-scene.minimum[1]>1.5f&&scene.maximum[2]-scene.minimum[2]>1.5f);
 std::cout<<"Reference vehicle: "<<triangles<<" triangles, "<<scene.images.size()<<" embedded textures, native +X nose; dimensions ";
 for(int i=0;i<3;i++){std::cout<<scene.maximum[i]-scene.minimum[i]<<" ";}
 std::cout<<"\n";
}
