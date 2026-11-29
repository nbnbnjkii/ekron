#pragma once
#include <algorithm>
#include <cmath>
namespace sandbox {
// Native adaptation of tools/vehicle-reference/src/drive/vehicle.ts.
// Coordinates: nose +X, yaw turns towards -Z; units metres / seconds / newtons.
inline constexpr float kCarForwardLimit=50.f/3.6f,kCarReverseLimit=12.f/3.6f;
struct VehicleDrive {
 float throttle=0,steerInput=0,steer=0,rpm=850,shiftTime=0;
 float slip=0,impact=0;
 int gear=0;
 bool reverse=false,enabled=false;
};
inline float vehicleTorque(float rpm){
 constexpr float r[]={0,800,1500,2500,3500,4300,4800,5100};
 constexpr float t[]={120,150,200,235,225,185,110,0};
 for(int i=1;i<8;i++)if(rpm<=r[i])return t[i-1]+(t[i]-t[i-1])*(rpm-r[i-1])/(r[i]-r[i-1]);
 return 0;
}
inline void stepVehicleDrive(VehicleDrive &d,float &vx,float &vz,float &yaw,float dt,int contacts,float mass=1500){
 if(!d.enabled||dt<=0||dt>.05f)return;
 const float input=std::isfinite(d.throttle)?std::clamp(d.throttle,-1.f,1.f):0;
 const float steering=std::isfinite(d.steerInput)?std::clamp(d.steerInput,-1.f,1.f):0;
 const float c=std::cos(yaw),s=std::sin(yaw);
 float speed=vx*c-vz*s,lateral=vx*s+vz*c;
 const float lock=.58f/(1+std::pow(std::abs(speed)/9.f,1.6f));
 const float target=steering*lock;
 const float rate=std::abs(target)>std::abs(d.steer)?2.6f:4.2f;
 d.steer+=std::clamp(target-d.steer,-rate*dt,rate*dt);
 float throttle=0,brake=0;
 if(input>.02f){if(speed<-1)brake=input;else{throttle=input;d.reverse=false;}}
 else if(input<-.02f){if(speed>1)brake=-input;else{throttle=-input;d.reverse=true;}}
 constexpr float gears[]={3.78f,2.6f,1.55f,1.f};
 d.gear=std::clamp(d.gear,0,3);
 d.shiftTime=std::max(0.f,d.shiftTime-dt);
 float ratio=(d.reverse?4.12f:gears[d.gear])*4.625f;
 const float wheelRpm=std::abs(speed)/.4f*60/(2*3.14159265f);
 float rpm=std::clamp(wheelRpm*ratio,850.f,5000.f);
 if(!d.reverse&&d.shiftTime==0){
  int before=d.gear;
  if(rpm>4300&&d.gear<3)++d.gear;
  else if(rpm<1500&&d.gear>0)--d.gear;
  if(before!=d.gear){d.shiftTime=.3f;ratio=gears[d.gear]*4.625f;rpm=std::clamp(wheelRpm*ratio,850.f,5000.f);}
 }
 // Engine may rev in air but cannot propel or turn an unsupported car.
 const float wanted=contacts?rpm:850+throttle*4150;
 d.rpm+=(wanted-d.rpm)*(1-std::exp(-10*dt));
 if(contacts<=0){d.slip=0;return;}
 const float grip=std::clamp(contacts/4.f,0.f,1.f)*mass*9.81f;
 float drive=vehicleTorque(std::max(850.f,wheelRpm*ratio))*ratio*.88f/.4f*throttle*(d.shiftTime>0?.35f:1.f)*(d.reverse?-1.f:1.f);
 // Automatic low-range torque below walking speed; never bypass tyre grip.
 const float crawl=1+2.5f*std::clamp((2.f-std::abs(speed))/1.2f,0.f,1.f);
 drive*=crawl;
 // Civilian off-roader: softer road acceleration, smooth governor, preserved crawl torque.
 drive*=1-.35f*std::clamp((std::abs(speed)-2.f)/3.f,0.f,1.f);
 const float limit=d.reverse?kCarReverseLimit:kCarForwardLimit;
 drive*=std::clamp((limit-std::abs(speed))/1.5f,0.f,1.f);
 drive=std::clamp(drive,-grip,grip);
 const float resistance=mass*9.81f*.022f+.45f*speed*speed;
 const float stop=(brake*mass*9.81f+resistance)*dt/mass;
 speed+=drive/mass*dt;
 speed=std::copysign(std::max(0.f,std::abs(speed)-stop),speed);
 speed=std::clamp(speed,-kCarReverseLimit,kCarForwardLimit);
 // Friction ellipse: acceleration leaves less lateral grip, unlike independent damping.
 const float available=std::sqrt(std::max(0.f,grip*grip-drive*drive));
 const float lateralImpulse=std::clamp(-lateral*mass,-available*dt,available*dt);
 d.slip=std::clamp(std::abs(lateral)/5.f,0.f,1.f);
 lateral+=lateralImpulse/mass;
 float yawRate=speed/2.38f*std::tan(d.steer);
 const float maxYawRate=9.81f*.92f/std::max(2.f,std::abs(speed));
 yaw-=std::clamp(yawRate,-maxYawRate,maxYawRate)*dt;
 const float nc=std::cos(yaw),ns=std::sin(yaw);
 vx=nc*speed+ns*lateral;vz=-ns*speed+nc*lateral;
}
}
