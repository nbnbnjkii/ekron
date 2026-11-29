#pragma once
#include "BodyContacts.h"
namespace sandbox {
struct SuspensionResult {int contacts=0;float force=0;};
// Four independent compression-only spring/dampers. The city remains immutable.
// Rest compression reference .18 m, bump limit .24 m, droop reach .40 m; mass-scaled k.
// The contact footprint is measured from the original model tyre bottom.
// Radius/width envelope follows the reference tyre over edges instead of a centre-only ray.
template<class Ground>
inline SuspensionResult stepSuspension(Object&o,float dt,Ground ground,bool apply=true){
 SuspensionResult result;
 if(!isVehicle(o.type))return result;
 if(o.frozen||o.anchored||o.destroyed||std::cos(o.tiltX)*std::cos(o.tiltZ)<.55f){
  for(auto&wheel:o.wheels){wheel.load=0;wheel.grounded=false;}return result;
 }
 const float mass=World::mass(o),k=mass*18.f/(4*.09f);
 auto b=World::bounds(o);float ix=mass*(b.h*b.h+b.d*b.d)/12,iz=mass*(b.w*b.w+b.h*b.h)/12;
 float torqueX=0,torqueZ=0;int i=0;
 // Measured original GLB hubs after its existing +90-degree import transform.
 for(float x:{-1.016292f,1.321480f})for(float z:{-.723195f,.723195f}){
  auto point=vehicleTyrePoint(o,x*2/b.w,z*2/b.d);auto &wheel=o.wheels[i++];
  float h=ground(point.x,point.z,point.y+.22f,point.y-.4f);
  const float heading=o.yaw-(x>0?o.drive.steer:0);
  const float c=std::cos(heading),s=std::sin(heading);
  for(int sample=-4;sample<=4;++sample){
   const float along=sample*.093107f,arc=std::sqrt(.144421f-along*along)-.380028f;
   for(int strip=-1;strip<=1;++strip){const float side=strip*.1f;
    const float height=ground(point.x+c*along+s*side,point.z-s*along+c*side,point.y+.4f,point.y-.4f);
    if(std::isfinite(height))h=std::max(h,height+arc);
   }
  }
  wheel.grounded=std::isfinite(h)&&point.y-h<=.4f&&point.y-h>=-.24f;
  wheel.compression=wheel.grounded?std::clamp(.18f-(point.y-h),0.f,.24f):0;
  wheel.load=0;
  if(apply&&dt>0){const float target=wheel.grounded?std::clamp(h-point.y,-.4f,.24f):-.4f;
   wheel.offset+=std::clamp(target-wheel.offset,-2.6f*dt,2.6f*dt);}
  if(!wheel.grounded)continue;
  result.contacts++;
  float rx=point.x-b.x,rz=point.z-b.z;
  float speed=o.vy+o.spinZ*rx-o.spinX*rz;
  const float damper=(speed<0?3300.f:4600.f)*(mass/1500.f);
  // Corner weighting balances the measured unequal axle distances about the COM.
  const float spring=k*2*(x<0?1.321480f:1.016292f)/(1.321480f+1.016292f);
  const float bumpStop=260000.f*(mass/1500.f)*std::max(0.f,.18f-(point.y-h)-.24f);
  wheel.load=std::clamp(spring*wheel.compression+bumpStop-damper*speed,0.f,mass*18.f*1.5f);
  result.force+=wheel.load;torqueX-=rz*wheel.load;torqueZ+=rx*wheel.load;
 }
 if(apply){o.vy+=result.force/mass*dt;o.spinX+=torqueX/ix*dt;o.spinZ+=torqueZ/iz*dt;}
 return result;
}
}
