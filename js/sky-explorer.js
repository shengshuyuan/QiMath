/**
 * [INPUT]: 使用本地 THREE 的缓冲几何体与角色头饰标识。
 * [OUTPUT]: MT.skyExplorer.build 生成红帽探险家。rounded 生成圆角道具。
 * [POS]: 与小龙共享肩、髋、眼睑和装备接口。按活动关节合并静态零件。
 * [PROTOCOL]: Update this header on change, then check AGENTS.md
 */
(function (MT) {
  'use strict';

  // 把立方体各面的采样点推到圆角表面。平面与弧面共用切线。
  function rounded(w,h,d,rad) {
    var T=window.THREE, g=new T.BoxGeometry(w,h,d,8,8,8);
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

  function build(hat) {
    var T=window.THREE, root=new T.Group(), sets=new Map();
    var ball=new T.SphereGeometry(1,16,12);
    var material=new T.MeshStandardMaterial({vertexColors:true,roughness:0.62});
    var matrix=new T.Matrix4(), normal=new T.Matrix3(), point=new T.Vector3(), q=new T.Quaternion();
    var red=0xf62932, cherry=0xa51229, cream=0xfff8e6, skin=0xffb77d, ink=0x291a2c;
    var hair=0x52272a, honey=0xffaf16, blue=0x1376ea, navy=0x152f69, sea=0x16ccd6;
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
      var index=g.index.array;
      for (var j=0;j<index.length;j++) batch.i.push(index[j]+off);
      if (geo) geo.dispose();
    }
    function box(node,col,x,y,z,w,h,d,r,rz) {
      shape(node,col,x,y,z,1,1,1,rz,0,0,rounded(w,h,d,r));
    }
    var body=joint(root,0,0,0), head=joint(body,0,1.77,-0.025);
    var pack=joint(body,0,0.9,0.32), scarf=joint(body,0.25,1.24,0.24);
    var eyes=[], arms=[], legs=[];
    box(body,blue,0,0.92,0,0.79,0.84,0.59,0.235);
    box(body,navy,0,0.58,0,0.74,0.34,0.56,0.14);
    box(body,cream,0,0.93,-0.296,0.042,0.52,0.028,0.012);
    shape(body,honey,0,1.22,0,0.49,0.155,0.4);
    shape(scarf,0xff7421,0.14,-0.08,0.25,0.13,0.065,0.37,0,0.34,0.45);
    box(pack,0x783726,0,0,0.06,0.75,0.76,0.36,0.14);
    box(pack,0xcf6827,0,-0.04,0.19,0.68,0.53,0.24,0.1);
    box(pack,0xffab32,0,0.12,0.25,0.71,0.29,0.2,0.09);
    box(pack,0x84452e,0,-0.02,0.36,0.16,0.21,0.046,0.02);
    box(pack,0xffdc54,0,-0.03,0.39,0.105,0.096,0.03,0.012);
    shape(pack,sea,0,0.38,0.07,0.5,0.11,0.135);
    // 圆脸、发尾、眉弓、双层瞳孔和独立眼部高光。
    shape(head,hair,0,0.06,0.097,0.742,0.692,0.69);
    box(head,skin,0,0,-0.097,1.335,1.18,1.155,0.47);
    shape(head,0x6a2031,0,-0.203,-0.664,0.145,0.098,0.029);
    shape(head,0xff776a,0,-0.25,-0.687,0.088,0.041,0.014);
    shape(head,skin,0,-0.078,-0.674,0.068,0.053,0.053);
    [-1,1].forEach(function (s) {
      var eye=joint(head,s*0.282,0.015,-0.642);
      eyes.push(eye);
      shape(eye,cream,0,0,0,0.139,0.176,0.066);
      shape(eye,ink,-s*0.008,0,-0.04,0.112,0.15,0.061);
      shape(eye,0x99492d,-s*0.009,-0.072,-0.088,0.063,0.039,0.012);
      shape(eye,0xffffff,0.034,0.072,-0.091,0.039,0.041,0.015);
      shape(head,hair,s*0.289,0.228,-0.605,0.121,0.036,0.034,-s*0.15);
      shape(head,0xff8265,s*0.437,-0.133,-0.612,0.107,0.049,0.026,0,0,-s*0.47);
      shape(head,skin,s*0.66,-0.074,-0.047,0.137,0.186,0.117);
      shape(head,0xe97752,s*0.724,-0.072,-0.122,0.056,0.092,0.05);
      shape(head,hair,s*0.6,0.18,-0.29,0.12,0.298,0.153,s*0.21);
      for (var k=0;k<4;k++) {
        var a=0.2+k*0.41;
        shape(head,k%2 ? 0x663029 : hair,s*0.60*Math.sin(a),-0.082,0.135+0.527*Math.cos(a),
          0.176,0.404,0.185,s*(0.25-k*0.08));
      }
      shape(head,hair,s*0.332,0.381,-0.494,0.271,0.127,0.118,s*0.51);
      shape(body,0x934629,s*0.306,0.974,-0.224,0.069,0.297,0.065,-s*0.13);
      box(body,honey,s*0.298,0.923,-0.278,0.134,0.091,0.062,0.024);
      box(pack,0x673527,s*0.258,0.38,0.07,0.074,0.239,0.29,0.032);
      var arm=joint(body,s*0.428,1.1,0), leg=joint(root,s*0.199,0.583,0);
      arms.push(arm); legs.push(leg);
      shape(arm,blue,s*0.074,-0.152,0,0.178,0.296,0.18,s*0.22);
      shape(arm,cream,s*0.105,-0.327,-0.035,0.174,0.091,0.176);
      shape(arm,skin,s*0.114,-0.43,-0.073,0.158,0.173,0.17);
      shape(arm,skin,s*0.034,-0.41,-0.196,0.084,0.104,0.081);
      shape(leg,navy,0,-0.162,0,0.174,0.268,0.179);
      shape(leg,cream,0,-0.323,0,0.158,0.121,0.16);
      box(leg,red,0,-0.415,-0.061,0.37,0.26,0.527,0.122);
      box(leg,cream,0,-0.522,-0.061,0.395,0.113,0.548,0.05);
      box(leg,honey,0,-0.33,-0.153,0.284,0.083,0.127,0.04);
    });
    if (hat==='redcap') {
      shape(head,red,0,0.505,0.02,0.797,0.541,0.772);
      shape(head,cherry,0,0.415,0,0.799,0.163,0.777);
      shape(head,red,0,0.437,-0.487,0.746,0.103,0.684,0,0.072);
      shape(head,cherry,0,1.045,0.02,0.092,0.052,0.092);
      shape(head,cream,0,0.681,-0.707,0.192,0.177,0.045,0,-0.31);
      box(head,0xff9414,0,0.68,-0.756,0.185,0.185,0.046,0.021,Math.PI/4);
      box(head,0xffba34,0,0.444,0.779,0.263,0.085,0.053,0.02);
    }
    sets.forEach(function (data,node) {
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
