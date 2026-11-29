#pragma once
#include "MeshGeometry.h"
namespace sandbox {
inline void appendArmSegment(std::vector<MeshVertex>&out,physics::Vec3 from,physics::Vec3 to,float radius,physics::Vec3 color){
 auto axis=physics::normalized(to-from);float length=physics::length(to-from);if(length<.0001f)return;
 auto x=physics::normalized(physics::cross(axis,{0,0,1}));if(physics::length(x)<.5f)x={1,0,0};auto z=physics::cross(x,axis),center=(from+to)*.5f;
 size_t begin=out.size();appendCube(out,{0,0,0,radius*2,length,radius*2,color.x,color.y,color.z,Plain});
 for(size_t i=begin;i<out.size();++i){auto &v=out[i];auto p=center+x*v.x+axis*v.y+z*v.z,n=x*v.nx+axis*v.ny+z*v.nz;v.x=p.x;v.y=p.y;v.z=p.z;v.nx=n.x;v.ny=n.y;v.nz=n.z;}
}
inline void appendGripHand(std::vector<MeshVertex>&out,physics::Vec3 p){
 appendCube(out,{p.x,p.y,p.z,.09f,.075f,.11f,.19f,.23f,.17f,Plain});
 for(int i=0;i<4;++i)appendCube(out,{p.x-.033f+i*.022f,p.y+.015f,p.z-.052f,.017f,.034f,.028f,.62f,.46f,.33f,Plain});
 appendCube(out,{p.x-.045f,p.y-.012f,p.z-.01f,.032f,.045f,.06f,.62f,.46f,.33f,Plain});
}
// Existing sandbox tools, not new weapons. The remote uses its original GLB separately.
inline void appendHeldTool(std::vector<MeshVertex>&out,int tool,physics::Vec3 p){
 if(tool<=0||tool==4)return;
 auto part=[&](float x,float y,float z,float w,float h,float d,physics::Vec3 color){appendCube(out,{p.x+x,p.y+y,p.z+z,w,h,d,color.x,color.y,color.z,Plain});};
 part(0,0,0,.14f,.11f,.28f,{.17f,.23f,.26f});
 part(0,-.09f,.075f,.065f,.13f,.075f,{.09f,.11f,.10f});
 part(0,.057f,-.015f,.095f,.018f,.17f,{.47f,.55f,.56f});
 const physics::Vec3 glow=tool==2?physics::Vec3{1,.48f,.08f}:tool==3?physics::Vec3{.9f,.15f,.15f}:physics::Vec3{.18f,.9f,.72f};
 part(0,.025f,-.155f,.07f,.045f,.035f,glow);
 if(tool==2)for(int side:{-1,1}){part(side*.095f,0,-.15f,.025f,.025f,.19f,{.4f,.46f,.46f});part(side*.08f,0,-.245f,.05f,.035f,.035f,glow);}
}
inline void appendFirstPersonArms(std::vector<MeshVertex>&out,int tool){
 if(tool<=0)return;
 for(int side:{-1,1}){
  if(tool!=4&&side<0)continue;
  physics::Vec3 shoulder{side*.35f,-.54f,-.08f},elbow{side*.27f,-.35f,-.24f};
  physics::Vec3 hand=tool==4?physics::Vec3{side*.195f,-.235f,-.51f}:physics::Vec3{.13f,-.26f,-.375f};
  appendArmSegment(out,shoulder,elbow,.065f,{.24f,.31f,.22f});appendArmSegment(out,elbow,hand,.047f,{.28f,.35f,.25f});appendGripHand(out,hand);
 }
 appendHeldTool(out,tool,{.13f,-.17f,-.45f});
}
}
