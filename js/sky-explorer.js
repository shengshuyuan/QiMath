/**
 * [INPUT]: 读取 THREE、MT.skyScoutParts 与 sky-meshes 注入的网格解码器。
 * [OUTPUT]: MT.skyExplorer.build 装配 Blender 头模、眼睑和背带裤。rounded 生成圆角道具。
 * [POS]: 与小龙共享肩、髋、眼睑和装备接口。按活动关节合并静态零件。
 * [PROTOCOL]: Update this header on change, then check AGENTS.md
 */
(function (MT) {
  'use strict';

  // 把立方体各面的采样点推到圆角表面。平面与弧面共用切线。
  function rounded(w,h,d,rad,segments) {
    var steps=segments || 8;
    var T=window.THREE, g=new T.BoxGeometry(w,h,d,steps,steps,steps);
    var p=g.attributes.position, n=g.attributes.normal;
    var a=new T.Vector3(), b=new T.Vector3(), limit=new T.Vector3(w/2-rad,h/2-rad,d/2-rad);
    var low=limit.clone().negate();
    for (var i=0;i<p.count;i++) {
      a.fromBufferAttribute(p,i);
      b.copy(a).clamp(low,limit);
      a.sub(b).normalize();
      n.setXYZ(i,a.x,a.y,a.z);
      b.addScaledVector(a,rad);
      p.setXYZ(i,b.x,b.y,b.z);
    }
    return g;
  }

  function build(hat,modelParts) {
    var T=window.THREE, root=new T.Group(), sets=new Map();
    var ball=new T.SphereGeometry(1,12,9);
    var material=new T.MeshStandardMaterial({vertexColors:true,roughness:0.62});
    var matrix=new T.Matrix4(), normal=new T.Matrix3(), point=new T.Vector3(), q=new T.Quaternion();
    var red=0xf62932, cream=0xffefd3, skin=0xffae73;
    var hair=0x5a2919, honey=0xffaf26, blue=0x1b68cf, navy=0x143881, sea=0x27d6ff;
    function joint(parent,x,y,z) {
      var node=new T.Group();
      parent.add(node);
      node.position.set(x,y,z);
      sets.set(node,{p:[],n:[],c:[],i:[]});
      return node;
    }
    function shape(node,col,x,y,z,w,h,d,rz,rx,ry,geo) {
      var g=geo || ball, batch=sets.get(node), off=batch.p.length/3;
      var rgb=new T.Color(col), pos=g.attributes.position;
      q.setFromEuler(new T.Euler(rx||0,ry||0,rz||0));
      matrix.compose(point.set(x,y,z),q,new T.Vector3(w,h,d));
      normal.getNormalMatrix(matrix);
      for (var k=0;k<pos.count;k++) {
        point.fromBufferAttribute(pos,k).applyMatrix4(matrix);
        batch.p.push(point.x,point.y,point.z);
        point.fromBufferAttribute(g.attributes.normal,k).applyNormalMatrix(normal);
        batch.n.push(point.x,point.y,point.z);
        var light=0.89+point.y*0.105;
        batch.c.push(rgb.r*light,rgb.g*light,rgb.b*light);
      }
      var index=g.index && g.index.array;
      var count=index ? index.length : pos.count;
      for (var j=0;j<count;j++) batch.i.push((index ? index[j] : j)+off);
      if (geo) geo.dispose();
    }
    function box(node,col,x,y,z,w,h,d,r,rz) {
      shape(node,col,x,y,z,1,1,1,rz,0,0,rounded(w,h,d,r,6));
    }
    var body=joint(root,0,0,0), head=joint(body,0,1.79,-0.025);
    var pack=joint(body,0,0.9,0.32), scarf=joint(body,0.25,1.24,0.24);
    var eyes=[], arms=[], legs=[];
    var attach=modelParts(MT.skyScoutParts);
    ['face','hair','smile'].forEach(function (name) { attach(head,name); });
    if (hat==='redcap') {
      attach(head,'cap');
    } else {
      // 摘下红帽后用完整的头发承托营地头饰。
      shape(head,hair,0,0.39,0.05,0.645,0.451,0.661);
    }
    // 亚麻短袖、牛仔背带裤与橙色领巾。
    box(body,cream,0,0.95,0,0.74,0.70,0.57,0.23);
    box(body,navy,0,0.643,0,0.755,0.43,0.57,0.15);
    box(body,blue,0,0.884,-0.246,0.544,0.42,0.132,0.061);
    box(body,0x397fdb,0,0.827,-0.31,0.32,0.174,0.05,0.024);
    shape(body,0xfa5909,0,1.23,0,0.48,0.125,0.409);
    shape(body,0xff8314,0,1.19,-0.311,0.244,0.138,0.103);
    shape(scarf,0xff660c,0.157,-0.08,0.27,0.105,0.064,0.38,0,0.4,0.45);
    shape(scarf,0xff8416,0.29,-0.017,0.18,0.109,0.063,0.323,0,0.28,0.95);
    // 背面在俯视镜头中常驻，云翼轮廓和搭扣用独立色块保留。
    box(pack,0x65291a,0,-0.018,0.076,0.719,0.69,0.377,0.14);
    box(pack,0x9e441f,0,-0.05,0.20,0.673,0.573,0.23,0.108);
    box(pack,0xc1652d,0,0.101,0.242,0.711,0.322,0.198,0.092);
    box(pack,0x713024,0,-0.107,0.333,0.157,0.212,0.05,0.02);
    box(pack,honey,0,-0.074,0.37,0.116,0.098,0.031,0.014);
    shape(pack,cream,0,0.107,0.361,0.097,0.089,0.039);
    shape(pack,sea,-0.358,-0.079,0.246,0.056,0.094,0.045,-0.12,0,0,new T.OctahedronGeometry(1));
    [-1,1].forEach(function (s,i) {
      var eye=joint(head,s*0.236,-0.011,-0.61);
      eyes.push(eye);
      attach(eye,'eye'+i+'Gloss',-eye.position.x,-eye.position.y,-eye.position.z);
      shape(pack,cream,s*0.083,0.083,0.35,0.067,0.06,0.04);
      shape(pack,cream,s*0.172,0.137,0.343,0.094,0.035,0.033,s*0.58);
      shape(pack,cream,s*0.165,0.08,0.345,0.066,0.026,0.026,s*0.38);
      shape(body,0x8a4026,s*0.322,1.029,-0.19,0.059,0.243,0.095,-s*0.105);
      box(body,blue,s*0.204,1.108,-0.262,0.119,0.273,0.086,0.039,-s*0.16);
      shape(body,honey,s*0.203,1.02,-0.322,0.052,0.055,0.028);
      var arm=joint(body,s*0.428,1.1,0), leg=joint(root,s*0.199,0.583,0);
      arms.push(arm); legs.push(leg);
      shape(arm,cream,s*0.045,-0.106,0,0.172,0.211,0.183,s*0.25);
      shape(arm,skin,s*0.102,-0.317,-0.029,0.125,0.237,0.129,s*0.118);
      shape(arm,skin,s*0.119,-0.481,-0.077,0.151,0.154,0.161);
      shape(arm,skin,s*0.039,-0.452,-0.185,0.076,0.103,0.078);
      shape(leg,navy,0,-0.126,0,0.193,0.26,0.192);
      shape(leg,0x5586c7,0,-0.269,0,0.195,0.086,0.189);
      box(leg,red,0,-0.415,-0.061,0.37,0.26,0.527,0.122);
      box(leg,cream,0,-0.522,-0.061,0.395,0.113,0.548,0.05);
      shape(leg,cream,0,-0.403,-0.254,0.164,0.089,0.091);
      shape(leg,cream,0,-0.327,-0.145,0.153,0.045,0.065);
    });
    sets.forEach(function (data,node) {
      if (!data.p.length) return;
      var geo=new T.BufferGeometry();
      ['position','normal','color'].forEach(function (key,i) {
        geo.setAttribute(key,new T.Float32BufferAttribute([data.p,data.n,data.c][i],3));
      });
      geo.setIndex(data.i);
      var mesh=new T.Mesh(geo,material);
      mesh.castShadow=true;
      node.add(mesh);
    });
    ball.dispose();
    return {root:root,body:body,head:head,pack:pack,eyes:eyes,armL:arms[0],armR:arms[1],
      legL:legs[0],legR:legs[1],scarf:scarf,explorer:true};
  }
  MT.skyExplorer={build:build,rounded:rounded};
})(window.MT=window.MT||{});
