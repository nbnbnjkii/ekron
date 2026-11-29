#include "../../sys/android/app/src/main/cpp/ObjectDynamics.h"
#include <cassert>
#include <iostream>
using namespace sandbox;
World restOnRock(bool driver,bool side=false){
 physics::CollisionMesh mesh;mesh.addBox({-20,-1,-20},{20,0,20});if(side)mesh.addBox({-3,0,0},{3,.3f,3});else mesh.addBox({0,0,-2},{3,.5f,2});mesh.build();
 World w;w.objects={{8,0,0,0}};w.objects[0].y=1;w.objects[0].drive.enabled=driver;ObjectDynamics sim;int seat=0;
 for(int i=0;i<1800;i++)sim.update(w,mesh,1.f/120,-1,{-20,-5,-20},{20,20,20},nullptr,driver?&seat:nullptr);
 assert(w.objects.size()==1);const auto &car=w.objects[0];assert(!car.awake);
 if(side)assert(car.tiltX<-.15f&&car.tiltX>-.35f);else assert(car.tiltZ>.15f&&car.tiltZ<.35f); // Natural front/rear support, not level snapping.
 assert(!objectOverlap(mesh,car,{car.x,car.y+World::bounds(car).h/2,car.z}));
 return w;
}
Object perchOnSlantedStone(bool driver){
 physics::CollisionMesh mesh;mesh.addBox({-20,-1,-20},{20,0,20});
 mesh.add({{-.6f,1.08f,-.6f},{.6f,1.32f,.6f},{.6f,1.32f,-.6f}});
 mesh.add({{-.6f,1.08f,-.6f},{-.6f,1.08f,.6f},{.6f,1.32f,.6f}});mesh.build();
 World w;w.objects={{8,0,0,0}};w.objects[0].y=1.5f;w.objects[0].tiltZ=.1974f;w.objects[0].drive.enabled=driver;
 ObjectDynamics sim;int seat=0;
 for(int i=0;i<1800;i++)sim.update(w,mesh,1.f/120,-1,{-20,-5,-20},{20,20,20},nullptr,driver?&seat:nullptr);
 assert(w.objects.size()==1);auto o=w.objects[0];assert(!o.awake&&o.y>.9f&&o.tiltZ>.15f);
 for(const auto &wheel:o.wheels)assert(!wheel.grounded&&wheel.load==0);
 return o;
}
int main(){
 auto empty=restOnRock(false),seated=restOnRock(true);
 const auto &a=empty.objects[0],&b=seated.objects[0];
 assert(std::abs(a.x-b.x)<.1f&&std::abs(a.y-b.y)<.03f&&std::abs(a.tiltX-b.tiltX)<.01f&&std::abs(a.tiltZ-b.tiltZ)<.03f);
 auto sideEmpty=restOnRock(false,true),sideSeated=restOnRock(true,true);
 assert(std::abs(sideEmpty.objects[0].tiltX-sideSeated.objects[0].tiltX)<.001f&&std::abs(sideEmpty.objects[0].y-sideSeated.objects[0].y)<.001f);
 auto perched=perchOnSlantedStone(false),occupiedPerch=perchOnSlantedStone(true);
 assert(perched.y==occupiedPerch.y&&perched.tiltZ==occupiedPerch.tiltZ);
 Object tyre{8,0,0,0};tyre.y=.1f;
 auto step=[](float x,float z,float,float){return x<0&&z<0?.1f:0.f;};
 stepSuspension(tyre,1.f/120,step);
 assert(tyre.wheels[0].compression>tyre.wheels[1].compression);
 assert(tyre.wheels[0].offset>tyre.wheels[1].offset);
 auto wheels=tyre.wheels;
 stepSuspension(tyre,0,step,false);for(int i=0;i<4;++i)assert(tyre.wheels[i].offset==wheels[i].offset);
 for(int i=0;i<30;i++)stepSuspension(tyre,1.f/120,[](float,float,float,float){return -INFINITY;});
 for(const auto &wheel:tyre.wheels){assert(!wheel.grounded&&wheel.load==0&&wheel.offset<-.39f);}
 // Actual moving chassis, suspension bump stop/rebound, no jump button or upward velocity injection.
 physics::CollisionMesh bump;bump.addBox({-30,-1,-20},{60,0,20});bump.addBox({0,0,-2},{.4f,.44f,2});bump.build();
 World w;w.objects={{8,0,-5,0}};auto &car=w.objects[0];car.y=.09f;car.vx=15;car.drive.enabled=true;car.drive.throttle=.3f;
 ObjectDynamics sim;int seat=0;float upward=0;bool airborne=false;
 for(int i=0;i<480;i++){
  assert(!w.objects.empty());w.objects[0].awake=true;
  sim.update(w,bump,1.f/120,-1,{-30,-5,-20},{60,20,20},nullptr,&seat);
  assert(w.objects.size()==1);const auto &o=w.objects[0];upward=std::max(upward,o.vy);
  int contacts=0;for(const auto &wheel:o.wheels)contacts+=wheel.grounded;
  if(o.x>0&&contacts==0)airborne=true;
 }
 assert(upward>1&&airborne&&w.objects[0].x>5);
 std::cout<<"UAZ suspension: occupied/unoccupied rock support agrees, physical tilt, independent wheel travel/droop, bump-stop rebound and airborne clearance OK\n";
}
