#pragma once
#include "CollisionMesh.h"
namespace sandbox {
struct CarCameraPose {physics::Vec3 eye;float yaw=0,pitch=0;};
struct CarCamera {
 float orbitYaw=0,elevation=.38f,headYaw=0,headPitch=0;
 void reset(float carYaw){orbitYaw=carYaw-1.57079632679f;elevation=.38f;headYaw=headPitch=0;}
 void look(float dx,float dy,bool outside){
  if(!std::isfinite(dx)||!std::isfinite(dy))return;
  if(outside){orbitYaw=std::remainder(orbitYaw-dx*.004f,6.2831853f);elevation=std::clamp(elevation+dy*.004f,-.1f,1.48f);}
  else{headYaw=std::clamp(headYaw-dx*.004f,-2.6f,2.6f);headPitch=std::clamp(headPitch-dy*.004f,-1.2f,1.2f);}
 }
 // cast returns distance to the first obstruction; own chassis must be excluded.
 template<class Cast> CarCameraPose pose(physics::Vec3 seat,float carYaw,bool outside,Cast cast)const{
  if(!outside)return {seat,carYaw-1.57079632679f+headYaw,headPitch};
  physics::Vec3 target=seat+physics::Vec3{0,.1f,0};
  physics::Vec3 delta{std::sin(orbitYaw)*std::cos(elevation)*5.2f,std::sin(elevation)*5.2f,std::cos(orbitYaw)*std::cos(elevation)*5.2f};
  float distance=physics::length(delta),safe=distance;auto direction=delta*(1/distance);
  for(auto offset:std::array<physics::Vec3,7>{{{0,0,0},{.16f,0,0},{-.16f,0,0},{0,.16f,0},{0,-.16f,0},{0,0,.16f},{0,0,-.16f}}})safe=std::min(safe,cast(target+offset,direction,distance));
  auto eye=target+direction*std::max(0.f,safe-.18f);
  return {eye,orbitYaw,-elevation};
 }
};
}
