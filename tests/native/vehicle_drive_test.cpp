#include "../../sys/android/app/src/main/cpp/ObjectDynamics.h"
#include "../../sys/android/app/src/main/cpp/Interaction.h"
#include <cassert>
#include <iostream>
using namespace sandbox;
void controls(){
 VehicleDrive d;d.enabled=true;d.throttle=1;d.steerInput=1;float x=0,z=0,yaw=0;
 for(int i=0;i<120;i++)stepVehicleDrive(d,x,z,yaw,1.f/120,0);
 assert(x==0&&z==0&&yaw==0&&d.rpm>4000); // no air propulsion/steering
 d={};d.enabled=true;d.steerInput=1;
 for(int i=0;i<120;i++)stepVehicleDrive(d,x,z,yaw,1.f/120,4);
 assert(yaw==0); // no pivot in place
 d.throttle=1;
 for(int i=0;i<120;i++)stepVehicleDrive(d,x,z,yaw,1.f/120,4);
 assert(std::hypot(x,z)>1&&yaw<0); // right stick turns right (+X nose -> +Z)
 d.steerInput=0;d.throttle=-1;
 for(int i=0;i<1200;i++)stepVehicleDrive(d,x,z,yaw,1.f/120,4);
 assert(d.reverse&&(x*std::cos(yaw)-z*std::sin(yaw))<0);
}
float drive(int type,float height,bool ceiling=false,bool pit=false,bool narrow=false,float frame=1.f/60,bool crawl=false){
 physics::CollisionMesh mesh;
 if(!pit)mesh.addBox({-40,-1,-30},{80,0,30});
 if(height>0)mesh.addBox({2.1f,0,narrow?.26f:-4.f},{narrow?2.38f:4.f,height,narrow?.48f:4.f});
 if(ceiling)mesh.addBox({0,2.0f,-4},{5,3,4});
 mesh.build();World w;w.objects.clear();Object c{type,0,-4,0};c.y=.1f;c.drive.enabled=true;c.drive.throttle=1;w.objects.push_back(c);
 ObjectDynamics dynamics;int seat=0;
 for(int i=0;i<int(std::lround((crawl?40:6)/frame));i++){
  assert(!w.objects.empty());w.objects[0].awake=true;
  if(crawl){auto &car=w.objects[0];
   // Target 0.7 m/s (~2.5 km/h) using ONLY the gas/brake pedal, never overwrite velocity.
   car.drive.throttle=std::clamp((.7f-car.vx)*2.f,-1.f,1.f);
   assert(std::hypot(car.vx,car.vz)<1.1f);
  }
  float previousX=w.objects[0].x;
  dynamics.update(w,mesh,frame,-1,{-40,-60,-30},{80,15,30},nullptr,&seat);
  if(w.objects.empty()){assert(pit);return previousX;}
 }
 assert(!w.objects.empty());auto &o=w.objects[0];assert(std::isfinite(o.x)&&std::isfinite(o.y));return o.x;
}
int main(){
 controls();
 for(int type:{8,48}){
  assert(isVehicle(type));
  for(float h:{.20f,.35f,.44f})assert(drive(type,h)>8);
  assert(drive(type,.28f,false,false,true)>8);
  for(float h:{.20f,.35f,.44f})assert(drive(type,h,false,false,false,1.f/60,true)>8);
  assert(drive(type,.28f,false,false,true,1.f/30,true)>8);
  assert(drive(type,1.2f,false,false,false,1.f/60,true)<1);
  assert(drive(type,.35f,true,false,false,1.f/60,true)<1);
  assert(drive(type,1.2f)<1);assert(drive(type,.35f,true)<1);assert(drive(type,.35f,false,true)<0);
  float thirty=drive(type,0,false,false,false,1.f/30),sixty=drive(type,0);
  assert(std::abs(thirty-sixty)<.2f);
 }
 World w;w.objects.clear();w.objects.push_back({48,1,0,0});w.objects[0].yaw=1.57079632679f;
 assert(w.save("/tmp/ekron-vehicle-save.txt"));World restored;assert(restored.load("/tmp/ekron-vehicle-save.txt"));assert(restored.objects[0].type==48);assert(std::abs(restored.objects[0].yaw-1.57079632679f)<.001f);std::remove("/tmp/ekron-vehicle-save.txt");
 std::cout<<"Native drive: both vehicles cross 20/35/44 cm and narrow rocks with real torque; walls, ceiling and unsupported air block; crawl at 2.5 km/h without run-up, reverse/steering/save/30-60 FPS OK\n";
}
