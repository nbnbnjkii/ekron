#include "../../sys/android/app/src/main/cpp/CarCamera.h"
#include "../../sys/android/app/src/main/cpp/ObjectDynamics.h"
#include "../../sys/android/app/src/main/cpp/PlayerView.h"
#include <cassert>
#include <iostream>
using namespace sandbox;
int main(){
 VehicleDrive drive;drive.enabled=true;drive.throttle=1;float vx=0,vz=0,yaw=0;
 for(int i=0;i<120*120;++i){stepVehicleDrive(drive,vx,vz,yaw,1.f/120,4);assert(vx<=50.f/3.6f+.001f);}
 assert(vx>8);drive.throttle=-1;
 for(int i=0;i<120*60;++i){stepVehicleDrive(drive,vx,vz,yaw,1.f/120,4);assert(vx>=-12.f/3.6f-.001f);}
 assert(vx< -2);
 CarCamera camera;camera.reset(0);
 auto clear=[](physics::Vec3,physics::Vec3,float distance){return distance;};
 auto initial=camera.pose({0,1.5f,0},0,true,clear);assert(initial.eye.x< -4);
 camera.look(400,400,true);auto top=camera.pose({0,1.5f,0},0,true,clear);assert(top.eye.y>6&&top.pitch< -1.4f);
 auto turned=camera.pose({0,1.5f,0},2,true,clear);assert(turned.yaw==top.yaw); // no forced recenter on steering
 camera.look(100,-100,false);auto head=camera.pose({0,1.5f,0},0,false,clear);assert(head.pitch>0&&head.yaw< -1.8f);
 camera.reset(0);physics::CollisionMesh wall;wall.addBox({-2.2f,0,-8},{-2,10,8});wall.build();
 auto blocked=[&](physics::Vec3 from,physics::Vec3 direction,float distance){physics::CollisionMesh::RayHit hit;return wall.raycast(from,direction,distance,hit)?hit.distance:distance;};
 auto safe=camera.pose({0,1.5f,0},0,true,blocked);assert(safe.eye.x> -1.85f);
 Object rotated{8,0,0,0};rotated.yaw=1.57079632679f;
 assert(World::rayDistance(rotated,0,1,-3,0,0,1,8)<1.1f);
 physics::CollisionMesh floor;floor.addBox({-50,-1,-50},{50,0,50});floor.build();World w;w.objects={{8,0,0,0}};
 w.objects[0].y=.09f;w.objects[0].vx=2;w.objects[0].drive.enabled=true;w.objects[0].drive.throttle=.2f;
 ObjectDynamics sim;int seat=0;
 for(int i=0;i<120;i++)sim.update(w,floor,1.f/120,-1,{-50,-5,-50},{50,20,50},nullptr,&seat);
 for(const auto &wheel:w.objects[0].wheels)assert(std::abs(wheel.spin)>.05f&&std::isfinite(wheel.spin));
 auto angle=w.objects[0].wheels[0].spin;w.objects[0].frozen=true;
 for(int i=0;i<120;i++)sim.update(w,floor,1.f/120,-1,{-50,-5,-50},{50,20,50},nullptr,&seat);
 assert(w.objects[0].wheels[0].spin==angle);
 std::vector<MeshVertex> remote,gravity;appendFirstPersonArms(remote,4);appendFirstPersonArms(gravity,2);
 float remoteLo=1,remoteHi=-1,gravityLo=1;
 for(const auto &v:remote){assert(std::isfinite(v.x)&&std::isfinite(v.y)&&std::isfinite(v.z));remoteLo=std::min(remoteLo,v.x);remoteHi=std::max(remoteHi,v.x);}
 for(const auto &v:gravity)gravityLo=std::min(gravityLo,v.x);
 assert(remoteLo<-.2f&&remoteHi>.2f&&gravityLo>0); // Two controller arms, one gravity-tool arm.
 PlayerView player;player.updateBody({0,1.7f,0},.5f,1.f/60);
 for(bool prone:{false,true})for(bool crouch:{false,true}){
  std::vector<MeshVertex> body;player.append(body,{0,1.7f,0},crouch,prone,0,4);assert(!body.empty());
  auto anchor=player.remoteAnchor({0,1.7f,0},crouch,prone);assert(std::isfinite(anchor.y)&&physics::length(anchor-physics::Vec3{0,1.7f,0})<2);
 }
 std::cout<<"Vehicle presentation: 50/12 km/h, free/top/cockpit/wall-safe cameras, actual-motion wheel spin, one/two-hand tools and body attachments OK\n";
}
