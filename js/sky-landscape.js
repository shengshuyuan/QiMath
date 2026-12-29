/**
 * [INPUT]: 使用 THREE、实例绘制和本地 CC0 草地、土路与岩壁纹理。
 * [OUTPUT]: MT.skyLandscape.build 创建浮岛群，返回可换色的草坪材质。
 * [POS]: 路径随关卡切换，双击打开时使用程序纹理。sky-renderer 驱动相机和光照。
 * [PROTOCOL]: Update this header on change, then check AGENTS.md
 */
// CC0 纹理源见 https://github.com/a-better-life/wildblocks/blob/8bcd299e837c2d159eff400db7b9050f72bddc51/assets/CREDITS.md
// assets/tex/w0 的 a、p、c 分别对应 sky-turf、sky-path、sky-cliff。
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

  function terrain(T, group, rand, turf, cliff) {
    var n = 112;
    var surface = [0,0,0], uv = [0.5,0.5], faces = [];
    var wall = [], wallUV = [], colors = [], indices = [];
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
        wallUV.push(i/n*8,y/6);
        var color = new T.Color(layer[2]).multiplyScalar(tint);
        colors.push(color.r,color.g,color.b);
        if (!j) return;
        var u = i*layers.length+j, v = (i+1)*layers.length+j;
        indices.push(u-1,v-1,u,u,v-1,v);
      });
    }
    // 沿岩面弧长平铺。末端复制第一列，避免接缝处反向采样。
    for (var row=0;row<layers.length;row++) {
      wall.push.apply(wall,wall.slice(row*3,row*3+3));
      colors.push.apply(colors,colors.slice(row*3,row*3+3));
      wallUV.push(8,wallUV[row*2+1]);
    }
    function mesh(vertices, triangles, key, values, size, material) {
      var g = new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
      g.setAttribute(key,new T.Float32BufferAttribute(values,size));
      if (vertices===wall) g.setAttribute('uv',new T.Float32BufferAttribute(wallUV,2));
      g.setIndex(triangles);
      g.computeVertexNormals();
      var obj = new T.Mesh(g,material);
      obj.receiveShadow = true;
      group.add(obj);
    }
    mesh(surface,faces,'uv',uv,2,turf);
    mesh(wall,indices,'color',colors,3,cliff);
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

  // 用中脊和下垂叶尖塑造剪影。顶点色从暗叶根过渡到浅叶尖。
  function leafBlade(T) {
    var g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute([
      0,0,-1, -0.91,0,-0.33, 0,0.79,-0.23, 0.91,0,-0.33,
      -0.68,-0.07,0.52, 0,0.38,0.52, 0.68,-0.07,0.52, 0,-0.9,1.16
    ],3));
    g.setIndex([0,1,2, 0,2,3, 1,4,5, 1,5,2, 2,5,6, 2,6,3, 4,7,5, 5,7,6]);
    var colors=[];
    [0.47,0.8,0.87,0.78,0.98,1.07,0.91,1.16].forEach(function(c){colors.push(c,c,c);});
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    g.computeVertexNormals();
    return g;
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
      batches.wood.push([obj.matrix.clone(),new T.Color(0xa76b3d)]);
    }
    function crown(x,y,z,s) {
      add('bush',0x205526,x,y,z,s,0.62*s,s,0,rand()*TAU);
      for (var j=0;j<(far?17:104);j++) {
        var a=rand()*TAU, v=rand()*1.8-0.65, r=Math.cos(v)*s;
        var tint = v>0.57 ? [0x679c2b,0x91ba2b,0x5cad32] : [0x27843d,0x568d30,0x196532];
        add('leaf',tint[j%3],x+r*Math.sin(a),y+Math.sin(v)*s*0.62,z+r*Math.cos(a),
          s*0.146,s*0.058,s*(0.26+rand()*0.22),0.55-v*0.45,a,(rand()-0.5)*1.5);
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
      var h=(0.085+rand()*0.18)*(r>6.5?1.65:0.84);
      add('grass',[0x64992c,0x93ba36,0x589533,0x74a830][i%4],x,h*0.36,z,0.022+h*0.13,h,0.036,rand()-0.5,rand()*TAU,rand()-0.5);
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
        key==='leaf' ? leafBlade(T) : new T.IcosahedronGeometry(1,0);
      var mat=key==='leaf' ? new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}) : new T.MeshLambertMaterial();
      var mesh=new T.InstancedMesh(geo,mat,items.length);
      items.forEach(function (it,i) { mesh.setMatrixAt(i,it[0]);mesh.setColorAt(i,it[1]); });
      mesh.castShadow=!far && ['wood','bush','rock'].indexOf(key)>=0;
      mesh.receiveShadow=!far;
      mesh.frustumCulled=false;
      group.add(mesh);
    });
  }

  // 野外材质保留原程序地表的树荫与边缘衰减，根据绿蓝两通道的比例还原道路权重。
  function dress(T,turf,cliff) {
    if (location.protocol==='file:') return;
    var loader=new T.TextureLoader(), alive=true, path={value:0};
    var tiles=[];
    function tile(name,ready) {
      var texture=loader.load('css/sky-'+name+'.webp',function (map) {
        if (!alive) return;
        map.wrapS=map.wrapT=T.RepeatWrapping;
        map.anisotropy=4;
        ready(map);
      });
      tiles.push(texture);
    }
    turf.userData.path=path;
    turf.addEventListener('dispose',function () {
      alive=false;
      tiles.forEach(function (tile) {tile.dispose();});
    });
    tile('cliff',function (map) {
      cliff.map=map;
      cliff.color.setRGB(1.42,1.9,2.35);
      cliff.needsUpdate=true;
    });
    var cover, soil;
    function layer() {
      if (!cover || !soil) return;
      turf.onBeforeCompile=function(shader) {
        shader.uniforms.grassTile={value:cover};
        shader.uniforms.soilTile={value:soil};
        shader.uniforms.pathMix=path;
        shader.fragmentShader='uniform sampler2D grassTile, soilTile; uniform float pathMix;\n'+
          shader.fragmentShader.replace('#include <map_fragment>', [
            'vec4 tint = texture2D(map,vUv);',
            'float road = clamp((163.0*tint.b - 67.0*tint.g) / max(0.01,42.0*tint.b + 21.0*tint.g),0.,1.);',
            'float lighting = tint.g / (0.64 - road * 0.165);',
            'vec3 turfColor = texture2D(grassTile, vUv * 3.1).rgb;',
            'vec3 pathColor = texture2D(soilTile, vUv * 3.6).rgb * vec3(1.65,0.82,0.72);',
            'float edge = smoothstep(0.13,0.54, length(vUv - 0.5));',
            'turfColor *= mix(vec3(0.99,0.96,0.9),vec3(0.36,0.77,1.27),edge);',
            'diffuseColor.rgb *= mix(turfColor,pathColor,road*pathMix)*lighting;'
          ].join('\n'));
      };
      turf.needsUpdate=true;
    }
    tile('turf',function (map) { cover=map;layer(); });
    tile('path',function (map) { soil=map;layer(); });
  }

  function build(scene,world) {
    var T=window.THREE,rand=randomSource();
    var turf=new T.MeshStandardMaterial({map:meadow(T,rand),roughness:1});
    var remote=new T.MeshStandardMaterial({map:meadow(T,rand,true),roughness:1,color:0x74c9e2});
    var cliff=new T.MeshStandardMaterial({vertexColors:true,flatShading:true,roughness:1});
    dress(T,turf,cliff);
    function create(far) {
      var g=new T.Group();
      terrain(T,g,rand,far?remote:turf,cliff);
      foliage(T,g,rand,far);
      return g;
    }
    world.add(create(false));
    var distant=create(true);
    [[-19,-4,-12,0.55],[19.5,-5,-12,0.58],[0,-1.2,-22,0.78],[-18,-9,1,0.34],[19,-9,0,0.48]].forEach(function (p,i) {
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
