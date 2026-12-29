/**
 * [INPUT]: 使用本地 THREE 的缓冲几何与实例绘制。
 * [OUTPUT]: MT.skyLandscape.build 创建浮岛群，返回可换色的草坪材质。
 * [POS]: 仅负责静态地貌与植被。sky-renderer 驱动相机和光照。
 * [PROTOCOL]: Update this header on change, then check AGENTS.md
 */
(function (MT) {
  'use strict';

  var TAU = Math.PI * 2;
  var trees = [[-7.3,-3.9,1.04],[-5.3,-6.8,0.78],[6.3,-5.8,1],[8.1,-1.6,0.82],[-8.2,0.4,0.76]];
  function randomSource() {
    var state = 8841;
    return function () {
      state = state * 16807 % 2147483647;
      return state / 2147483647;
    };
  }

  // 平台保留半径 7.6 的行走区，边沿与下方岩层沿同一轮廓收缩。
  function radius(a) {
    return 9.45 + 0.39 * Math.sin(5*a) + 0.29 * Math.cos(8*a) + 0.16 * Math.sin(17*a) + 0.12 * Math.cos(32*a);
  }

  function terrain(T, group, rand, turf) {
    var n = 112;
    var surface = [0,0,0], uv = [0.5,0.5], faces = [];
    var wall = [], colors = [], indices = [];
    var layers = [
      [1,0,0x417435],[1.01,-0.18,0x285633],[0.995,-0.52,0x193727],
      [0.965,-0.65,0x452e23],[1.01,-1.37,0x887258],[0.99,-1.67,0x533b31],
      [0.98,-2.7,0x685242],[0.96,-4.4,0x493735],[0.83,-6.2,0x352c30],[0.01,-8.8,0x282135]
    ];
    for (var i=0; i<n; i++) {
      var a = i * TAU/n, x = Math.cos(a)*radius(a), z = Math.sin(a)*radius(a);
      surface.push(x,0,z);
      uv.push(0.5+x/21,0.5-z/21);
      faces.push(0,1+(i+1)%n,1+i);
      var tint = 0.72+rand()*0.48;
      layers.forEach(function (layer,j) {
        var r = layer[0] + (j>2 ? (rand()-0.5)*0.063 : 0);
        var y = layer[1] + (j ? (Math.sin(a*9)*0.12+rand()*0.14-0.07)*Math.min(3,j*0.5) : 0);
        wall.push(x*r,y,z*r);
        var color = new T.Color(layer[2]).multiplyScalar(tint);
        colors.push(color.r,color.g,color.b);
        if (!j) return;
        var u = i*layers.length+j, v = ((i+1)%n)*layers.length+j;
        indices.push(u-1,v-1,u,u,v-1,v);
      });
    }
    function mesh(vertices, triangles, key, values, size, material) {
      var g = new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
      g.setAttribute(key,new T.Float32BufferAttribute(values,size));
      g.setIndex(triangles);
      g.computeVertexNormals();
      var obj = new T.Mesh(g,material);
      obj.receiveShadow = true;
      group.add(obj);
    }
    mesh(surface,faces,'uv',uv,2,turf);
    mesh(wall,indices,'color',colors,3,new T.MeshStandardMaterial({vertexColors:true,flatShading:true}));
  }

  // 多尺度明暗、泥土和树荫共同写入一张地表纹理。
  function meadow(T,rand,far) {
    var size = far ? 256 : 768, pixels = new Uint8Array(size*size*4);
    for (var j=0; j<size; j++) {
      var z = (0.5-j/size)*21;
      var bend = Math.sin(z*0.83)*0.26;
      for (var i=0; i<size; i++) {
        var x = (i/size-0.5)*21, d = Math.sqrt(x*x+z*z);
        var noise = Math.sin(x*2.4+z)*Math.cos(z*3.8-x)*0.05 + Math.cos(x*9+z*5)*0.026;
        var light = 0.85 + noise + 0.052*Math.sin(x*0.94+Math.cos(z*1.2)) + rand()*0.26 - Math.max(0,d-4.5)*0.067;
        for (var t=0;t<trees.length;t++) {
          var dx=x-trees[t][0], dz=z-trees[t][1];
          light -= 0.37/(1+dx*dx+dz*dz);
        }
        var path = far ? 0 : Math.max(0,Math.min(1,(1.66-Math.abs(x-bend)+noise*4+(rand()-0.5)*0.55)*1.52));
        path *= Math.max(0,Math.min(1,(7.9-Math.abs(z))*0.8));
        var k = (j*size+i)*4;
        pixels[k] = (92+61*path)*light;
        pixels[k+1] = (163-42*path)*light;
        pixels[k+2] = (67+21*path)*light;
        pixels[k+3] = 255;
      }
    }
    var tex = new T.DataTexture(pixels,size,size,T.RGBAFormat);
    tex.needsUpdate = true;
    tex.magFilter = tex.minFilter = T.LinearFilter;
    return tex;
  }

  // 同类草叶、花瓣、岩石共用几何体。每一类只提交一次绘制。
  function foliage(T,group,rand,far) {
    var batches = {leaf:[], bush:[], wood:[], grass:[], petal:[], rock:[]};
    var obj = new T.Object3D();
    function add(key,color,x,y,z,w,h,d,rx,ry,rz) {
      obj.position.set(x,y,z);
      obj.scale.set(w,h,d);
      obj.rotation.set(rx||0,ry||0,rz||0);
      obj.updateMatrix();
      batches[key].push([obj.matrix.clone(),new T.Color(color)]);
    }
    function branch(x,y,z,dx,dy,dz,r) {
      var dir = new T.Vector3(dx,dy,dz);
      obj.position.set(x+dx/2,y+dy/2,z+dz/2);
      obj.scale.set(r,dir.length(),r);
      obj.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),dir.normalize());
      obj.updateMatrix();
      batches.wood.push([obj.matrix.clone(),new T.Color(0x825133)]);
    }
    function crown(x,y,z,s) {
      add('bush',0x205526,x,y,z,s,0.62*s,s,0,rand()*TAU);
      for (var j=0;j<(far?22:75);j++) {
        var a=rand()*TAU, v=rand()*1.8-0.65, r=Math.cos(v)*s;
        var tint = v>0.57 ? [0x65ab28,0x90bf30,0x53a633] : [0x167738,0x358e28,0x125b39];
        add('leaf',tint[j%3],x+r*Math.sin(a),y+Math.sin(v)*s*0.62,z+r*Math.cos(a),
          s*0.18,s*0.095,s*(0.31+rand()*0.22),0.56-v*0.45,a,rand()-0.5);
      }
    }
    trees.forEach(function (point,index) {
      var x=point[0],z=point[1],s=point[2];
      branch(x,0,z,0.23*s,1.86*s,0,0.32*s);
      for (var k=0;k<5;k++) {
        var a=k*TAU/5+index, dx=Math.cos(a)*s, dz=Math.sin(a)*s;
        branch(x,0.34*s,z,dx*0.76,-0.32*s,dz*0.76,0.16*s);
        branch(x+0.18*s,1.34*s,z,dx,1.38*s,dz,0.15*s);
        crown(x+dx, (2.78+rand()*0.55)*s,z+dz,s*(0.84+rand()*0.23));
        if (!far && index%2===0) add('petal',0xd73818,x+dx,2.35*s,z+dz+0.47,0.14,0.16,0.14);
      }
      crown(x,3.73*s,z,1.27*s);
    });
    if (far) {
      for (var m=0;m<16;m++) {
        var a=m*TAU/16, r=rand()*5;
        var h=0.5+rand()*2;
        if (Math.abs(r*Math.cos(a))<2.4 && Math.abs(r*Math.sin(a))<2.4) continue;
        add('rock',0x617370,r*Math.cos(a),0,r*Math.sin(a),1.4,h,1.6,0.2,a);
        crown(r*Math.cos(a),h*0.83,r*Math.sin(a),1.5);
      }
    }
    for (var i=0;i<(far?100:7900);i++) {
      var a=rand()*TAU, r=Math.sqrt(rand())*(radius(a)-0.04);
      var x=r*Math.cos(a),z=r*Math.sin(a);
      if (Math.abs(x-Math.sin(z*0.83)*0.26)<1.32 && Math.abs(z)<7.8) continue;
      var h=(0.075+rand()*0.16)*(r>7?1.8:0.75);
      add('grass',[0x558829,0x96bf39,0x448529,0x699928][i%4],x,h*0.36,z,0.022+h*0.13,h,0.036,rand()-0.5,rand()*TAU,rand()-0.5);
    }
    for (var b=0;b<90;b++) {
      var angle=b*TAU/90, dist=radius(angle)-rand()*0.9;
      var bx=dist*Math.cos(angle), bz=dist*Math.sin(angle);
      if (Math.abs(bx)<2.6) continue;
      var scale=0.35+rand()*0.61;
      if (b%4===0) add('rock',0x74848b,bx,0.15,bz,scale,scale*0.7,scale*0.75,0.2,angle,0.1);
      else crown(bx,0.07,bz,scale*0.74);
    }
    if (!far) {
      [[-6,2.8],[-5.4,5.8],[6.4,2.2],[5,5.6],[-6.6,-2],[7,-3.3],[3.5,-6.7],[-3.9,-6.5],[-3.6,7.6],[3,7.9]].forEach(function (point,n) {
        var color=[0x7652f6,0xffde40,0xff82be,0x9975ff,0xfff7ec][n%5];
        for (var f=0;f<19;f++) {
          var x=point[0]+(rand()-0.5)*2,z=point[1]+(rand()-0.5)*1.4,y=0.18+rand()*0.4;
          add('grass',0x41852d,x,y/2,z,0.045,y,0.036);
          for (var l=0;l<5;l++) {
            var a=l*TAU/5;
            add('petal',color,x+Math.cos(a)*0.066,y,z+Math.sin(a)*0.066,0.065,0.056,0.06);
          }
          add('petal',0xffc82c,x,y+0.035,z,0.048,0.048,0.048);
        }
      });
    }
    Object.keys(batches).forEach(function (key) {
      var items=batches[key];
      if (!items.length) return;
      var geo = key==='wood' ? new T.CylinderGeometry(0.63,1,1,7) :
        key==='grass' ? new T.ConeGeometry(1,1,3) :
        key==='leaf' ? new T.OctahedronGeometry(1) : new T.IcosahedronGeometry(1,0);
      var mesh=new T.InstancedMesh(geo,new T.MeshLambertMaterial(),items.length);
      items.forEach(function (it,i) { mesh.setMatrixAt(i,it[0]);mesh.setColorAt(i,it[1]); });
      mesh.castShadow=!far && ['wood','bush','rock'].indexOf(key)>=0;
      mesh.receiveShadow=!far;
      mesh.frustumCulled=false;
      group.add(mesh);
    });
  }

  function build(scene,world) {
    var T=window.THREE,rand=randomSource();
    var turf=new T.MeshStandardMaterial({map:meadow(T,rand),roughness:1});
    var remote=new T.MeshStandardMaterial({map:meadow(T,rand,true),roughness:1,color:0x74c9e2});
    function create(far) {
      var g=new T.Group();
      terrain(T,g,rand,far?remote:turf);
      foliage(T,g,rand,far);
      return g;
    }
    world.add(create(false));
    var distant=create(true);
    [[-20,-3,-14,0.54],[19.5,-5,-12,0.58],[1,-1.9,-24,0.76],[-18,-9,1,0.34],[19,-9,0,0.48]].forEach(function (p,i) {
      var g=i?distant.clone():distant;
      g.position.set(p[0],p[1],p[2]);
      g.scale.setScalar(p[3]);
      g.rotation.y=i*1.45;
      g.scale.z *= 0.84+0.1*i;
      scene.add(g);
    });
    return turf;
  }

  MT.skyLandscape={build:build};
})(window.MT=window.MT||{});
