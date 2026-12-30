/**
 * [INPUT]: 依赖 THREE、MT.skyExplorer、MT.skyScoutParts、MT.skyDragonParts、MT.skyCastParts 与浏览器纹理接口。
 * [OUTPUT]: 提供 MT.skyMeshes 网格解码、两种角色的共用装备、怪物下颌、眉弓和表情关节与资源释放函数。
 * [POS]: 构造角色、道具和彩虹桥。渲染器驱动桥面伸展。
 * [PROTOCOL]: Update this header on change, then check AGENTS.md
 */
(function (MT) {
  'use strict';

  var BADGE_HEX = [0xff4757, 0x2ed573, 0x8b5cf6, 0xffa502];

  function disposeObject3D(root, sharedSet) {
    if (!root) return;
    // 角色关节与花簇共享材质，单次卸载只释放一次。
    var released = new Set();
    function release(resource) {
      if (!resource || released.has(resource) || (sharedSet && sharedSet.has(resource))) return;
      released.add(resource);
      resource.dispose();
    }
    root.traverse(function (node) {
      if (node.isInstancedMesh) node.dispose();
      release(node.geometry);
      if (node.material) {
        var mats = Array.isArray(node.material) ? node.material : [node.material];
        for (var i = 0; i < mats.length; i++) {
          var m = mats[i];
          if (!m || (sharedSet && sharedSet.has(m))) continue;
          release(m.map);
          release(m.bumpMap);
          release(m);
        }
      }
    });
  }

  // 真实透明方格足球网
  function makeNetTexture() {
    var T = window.THREE;
    var c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    var ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 128, 128);
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = 3.5;
    for (var x = 0; x <= 128; x += 16) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 128); ctx.stroke();
    }
    for (var y = 0; y <= 128; y += 16) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(128, y); ctx.stroke();
    }
    var tex = new T.CanvasTexture(c);
    tex.wrapS = T.RepeatWrapping; tex.wrapT = T.RepeatWrapping;
    tex.repeat.set(2.2, 1.6);
    return tex;
  }

  function makeMushroom() {
    var T = window.THREE;
    var g = new T.Group();
    var stem = new T.Mesh(new T.CylinderGeometry(0.15, 0.2, 0.35, 8), new T.MeshStandardMaterial({ color: 0xfff7ed, roughness: 0.5 }));
    stem.position.y = 0.17;
    var cap = new T.Mesh(new T.SphereGeometry(0.36, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), new T.MeshStandardMaterial({ color: 0xff3b5c, roughness: 0.28 }));
    cap.position.y = 0.3; cap.castShadow = true;
    var dot = new T.Mesh(new T.SphereGeometry(0.08, 6, 6), new T.MeshBasicMaterial({ color: 0xffffff }));
    dot.position.set(0.13, 0.53, 0.12);
    g.add(stem, cap, dot);
    return g;
  }

  // 每个角色独立复用球面和材质。换装时随根节点释放。
  // 用局部顶点色给球体下缘补冷色阴影，所有同形部件共享几何体。
  function tintSphere(geo, radius) {
    var pos = geo.attributes.position, colors = [];
    for (var i=0;i<pos.count;i++) {
      var up = (pos.getY(i)/radius+1)*0.5;
      colors.push(0.69+up*0.35,0.74+up*0.28,0.87+up*0.13);
    }
    geo.setAttribute('color',new window.THREE.Float32BufferAttribute(colors,3));
    return geo;
  }

  function clayParts() {
    var T = window.THREE;
    var sphere = tintSphere(new T.SphereGeometry(1, 20, 14),1);
    var mats = {};
    return function (parent, color, x, y, z, rx, ry, rz) {
      if (!mats[color]) mats[color] = new T.MeshStandardMaterial({ color: color, vertexColors: true, roughness: 0.46 });
      var part = new T.Mesh(sphere, mats[color]);
      part.position.set(x, y, z);
      part.scale.set(rx, ry, rz);
      part.castShadow = rx > 0.15;
      parent.add(part);
      return part;
    };
  }

  // 每组以顶点数开头，每个顶点占 9 字节，末尾是 16 位三角索引。
  function modelParts(source, tint) {
    var T = window.THREE, geometry = {};
    var matte = new T.MeshStandardMaterial({vertexColors:true, roughness:0.74, side:T.DoubleSide});
    var gloss = new T.MeshStandardMaterial({vertexColors:true, roughness:0.25, side:T.DoubleSide});
    function unpack(key) {
      var raw = atob(source[key]);
      var bytes = Uint8Array.from(raw, function (c) { return c.charCodeAt(0); });
      var view = new DataView(bytes.buffer), count = view.getUint16(0,true);
      var coords = new Float32Array(count*3), colors = new Uint8Array(count*3);
      var offset = 2;
      for (var i=0;i<count;i++,offset+=9) {
        for (var j=0;j<3;j++) {
          coords[i*3+j] = view.getInt16(offset+j*2,true)/10000;
          colors[i*3+j] = bytes[offset+6+j];
        }
      }
      var indices = new Uint16Array((bytes.length-offset)/2);
      for (var k=0;k<indices.length;k++) indices[k] = view.getUint16(offset+k*2,true);
      var geo = new T.BufferGeometry();
      geo.setAttribute('position',new T.BufferAttribute(coords,3));
      geo.setAttribute('color',new T.BufferAttribute(colors,3,true));
      geo.setIndex(new T.BufferAttribute(indices,1));
      geo.computeVertexNormals();
      return geo;
    }
    return function attach(parent,key,x,y,z) {
      var geo = geometry[key] || (geometry[key] = unpack(key));
      var material = key.endsWith('Gloss') ? gloss : matte;
      if (key.endsWith('Tint')) {
        material = new T.MeshStandardMaterial({ color:tint, vertexColors:true, roughness:0.32,
          flatShading:key === 'jewelTint', emissive:tint, emissiveIntensity:0.16, side:T.DoubleSide });
      }
      var mesh = new T.Mesh(geo, material);
      mesh.name = key;
      mesh.position.set(x || 0,y || 0,z || 0);
      mesh.castShadow = true;
      parent.add(mesh);
      return mesh;
    };
  }

  function joint(parent,x,y,z) {
    var group=new window.THREE.Group();
    group.position.set(x,y,z);
    parent.add(group);
    return group;
  }

  function dragonRig(oval) {
    var p=new window.THREE.Group(), ivory=0xfff6e5, orange=0xff570c;
    var body = joint(p, 0, 0, 0);
    oval(body, ivory, 0, 0.84, 0, 0.56, 0.63, 0.49);
    oval(body, 0xffce76, 0, 0.79, -0.28, 0.43, 0.5, 0.27);
    var head = joint(body, 0, 1.74, -0.05);
    var attach = modelParts(MT.skyDragonParts);
    attach(head,'head');
    attach(head,'headGloss');
    var wings = [], legs = [], arms = [], eyes = [];
    [-1, 1].forEach(function (s, i) {
      // 眼球回到眼睑中心，眨眼时不会朝头部中心滑动。
      var eye = joint(head,-s*0.39,0.043,-0.59);
      ['eye'+i,'eye'+i+'Gloss'].forEach(function (key) {
        attach(eye,key,-eye.position.x,-eye.position.y,-eye.position.z);
      });
      eyes.push(eye);
      var arm = joint(body, s * 0.47, 1.05, 0);
      oval(arm, ivory, s * 0.09, -0.18, -0.09, 0.2, 0.30, 0.2).rotation.x = 0.48;
      var paw = attach(arm,'paw',s*0.15,-0.32,-0.23);
      paw.scale.x = s;
      paw.rotation.x = -0.48;
      arms.push(arm);
      var leg = joint(p, s * 0.29, 0.5, 0);
      oval(leg, ivory, 0, -0.16, 0, 0.23, 0.27, 0.23);
      oval(leg, 0xffe2b0, 0, -0.33, -0.1, 0.255, 0.17, 0.32);
      legs.push(leg);

      var wing = joint(body, s * 0.36, 1.03, 0.29);
      attach(wing,'wing').scale.x = s;
      wings.push(wing);
    });

    oval(body, orange, 0, 1.245, 0, 0.65, 0.19, 0.59);
    oval(body, 0xff7916, 0, 1.15, 0, 0.61, 0.14, 0.53);
    var pack = joint(body,-0.15,0.9,0.46);
    attach(pack,'pack');
    attach(pack,'packGloss');
    var scarf = joint(body, 0.32, 1.23, 0.42);
    attach(scarf,'scarf');
    var tail = joint(body, 0, 0.58, 0.29);
    attach(tail,'tail');
    return {root:p, eyes:eyes, pack:pack, legL:legs[0], legR:legs[1], armL:arms[0], armR:arms[1],
      wings:wings, head:head, tail:tail, scarf:scarf, body:body};
  }

  function makePlayer(hatId, avatar) {
    var T=window.THREE, oval=clayParts(), gold=0xffad20;
    var rig=avatar==='scout' && MT.skyScoutParts ? MT.skyExplorer.build(hatId,modelParts) : dragonRig(oval);
    var head=rig.head, p=rig.root;
    // 头饰沿用营地存档标识。
    if (hatId === 'astro') {
      var glass = oval(head, 0xa4defd, 0, 0.02, 0, 0.95, 0.94, 0.95);
      glass.material.transparent = true;
      glass.material.opacity = 0.24;
      glass.castShadow = false;
    } else if (hatId === 'wizard') {
      oval(head, 0x5934bb, 0, 0.49, 0, 0.92, 0.09, 0.8);
      var cone = new T.Mesh(new T.ConeGeometry(0.54, 0.9, 24), new T.MeshStandardMaterial({ color: 0x7946df }));
      cone.position.y = 0.94;
      head.add(cone);
      oval(head, gold, 0, 1.36, 0, 0.1, 0.1, 0.1);
    } else if (hatId === 'crown') {
      var crown = new T.Mesh(new T.CylinderGeometry(0.43, 0.36, 0.33, 16), new T.MeshStandardMaterial({ color: gold }));
      crown.position.y = 0.7;
      head.add(crown);
      for (var j = 0; j < 6; j++) {
        oval(head, 0xffcf32, Math.cos(j * Math.PI / 3) * 0.38, 0.87, Math.sin(j * Math.PI / 3) * 0.38, 0.085, 0.14, 0.085);
      }
    }
    var shield = new T.Mesh(new T.SphereGeometry(1.46,28,20),new T.MeshPhongMaterial({
      color:0x60e7ff, specular:0xffffff, shininess:36, transparent:true, opacity:0.21, depthWrite:false
    }));
    shield.position.y = 1.26;
    shield.visible = false;
    p.add(shield);
    var rim = new T.Mesh(new T.TorusGeometry(1.455,0.029,6,48),new T.MeshBasicMaterial({color:0x93faff}));
    shield.add(rim);
    var stars = joint(p,0,1.55,0);
    var starGeo = new T.OctahedronGeometry(0.19);
    var starMat = new T.MeshStandardMaterial({ color:0xffdb22, emissive:0xe57900, emissiveIntensity:0.54 });
    for (var n=0;n<3;n++) {
      var crystal = new T.Mesh(starGeo,starMat);
      var angle = n*Math.PI*2/3;
      crystal.scale.y = 1.5;
      crystal.position.set(1.24*Math.sin(angle),0,1.24*Math.cos(angle));
      stars.add(crystal);
    }
    stars.visible = false;
    var wildAura = new T.Mesh(new T.RingGeometry(0.92, 1.22, 40),
      new T.MeshBasicMaterial({ color: 0xffc533, side: T.DoubleSide, transparent: true, opacity: 0.88 }));
    wildAura.rotation.x = -Math.PI / 2;
    wildAura.position.y = 0.08;
    wildAura.visible = false;
    p.add(wildAura);
    rig.shield=shield;
    rig.stars=stars;
    rig.wildAura=wildAura;
    return rig;
  }

  function makePet(petId, level) {
    var T = window.THREE;
    var lv = level || 1;
    var g = new T.Group();
    var color = petId === 'fox' ? 0xff7b29 : petId === 'pup' ? 0x38bdf8 : petId === 'dragon' ? 0x10b981 : 0xffffff;
    var mat = new T.MeshStandardMaterial({ color: color, roughness: 0.28, metalness: 0.05 });
    var body = new T.Mesh(new T.SphereGeometry(0.35, 16, 12), mat);
    body.position.y = 0.34; body.castShadow = true;
    g.add(body);
    for (var e = -1; e <= 1; e += 2) {
      var ear = new T.Mesh(
        petId === 'bunny' ? new T.SphereGeometry(0.09, 10, 8).scale(1, 2.35, 1) : new T.ConeGeometry(0.14, 0.3, 4),
        new T.MeshStandardMaterial({ color: petId === 'bunny' ? 0xffa8c5 : color, roughness: 0.32 })
      );
      var eye = new T.Mesh(new T.SphereGeometry(0.046, 8, 6), new T.MeshBasicMaterial({ color: 0x2b193e }));
      eye.position.set(e * 0.13, 0.4, -0.316);
      g.add(eye);
      ear.position.set(e * 0.17, 0.74, 0);
      g.add(ear);
    }
    var tail = new T.Mesh(new T.SphereGeometry(0.13, 10, 8), new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35 }));
    tail.position.set(0, 0.28, 0.34);
    g.add(tail);
    if (lv >= 2) {
      var halo = new T.Mesh(
        new T.TorusGeometry(0.38, 0.045, 8, 20),
        new T.MeshStandardMaterial({ color: lv === 3 ? 0xfacc15 : 0x38bdf8, emissive: lv === 3 ? 0xd97706 : 0x0284c7, emissiveIntensity: 0.6 })
      );
      halo.rotation.x = Math.PI / 2; halo.position.y = 0.98;
      g.add(halo);
    }
    g.scale.setScalar(1 + (lv - 1) * 0.14);
    return g;
  }

  // 脸和肩膀朝向俯视镜头，脚掌和影子仍然贴地。
  function makeCritterMesh(isBounty, isBoss, isSprout) {
    var T = window.THREE, root = new T.Group();
    var skin = isBoss ? 'king' : isSprout ? 'mint' : isBounty ? 'amber' : 'plum';
    var attach = modelParts(MT.skyCastParts);
    var tilt = new T.Group(), upper = new T.Group();
    tilt.position.y = 0.86;
    tilt.rotation.x = -0.32;
    upper.position.y = -0.86;
    tilt.add(upper);
    root.add(tilt);
    // 旧缓存的紫角兽只有笑脸。模型更新前沿用原有表情。
    var parts = MT.skyCastParts;
    var bite = skin==='plum' && !!(parts.jaw && parts.bite && parts.blockEye && parts.brow);
    var rig = root.userData.face = {
      sides: [], boss: isBoss, material: attach(upper,skin).material,
      jaw: bite ? attach(upper,'jaw',0,0.391,0) : null,
      mouth: bite ? attach(upper,'bite',0,0.67,0.645) : attach(upper,'grin',0,0.67,0.672)
    };
    [-1,1].forEach(function (sign) {
      var lid = new T.Group();
      lid.position.set(sign*0.303,bite ? 1.191 : 1.059,0.638);
      upper.add(lid);
      attach(lid,bite ? 'blockEye' : 'lid');
      var brow = bite ? attach(upper,'brow',sign*0.303,1.46,0.782) : null;
      var pupil = attach(lid,'irisGloss',0,0,0.114);
      var glint = attach(lid,'sparkGloss',0.05,0.067,0.189);
      var arm = attach(upper,skin+'Arm',sign*(isBoss ? 0.937 : 0.811),0.73,0.135);
      var foot = attach(root,skin+'Foot',sign*0.386,0.14,0.17);
      var fin = attach(upper,isBoss ? 'mantle' : isSprout ? 'leaf' : 'pinion',sign*0.633,1,-0.124);
      arm.scale.x = fin.scale.x = sign;
      rig.sides.push({brow:brow,fin:fin,sign:sign,arm:arm,foot:foot,lid:lid,pupil:pupil,glint:glint});
    });
    return root;
  }

  // 光泽红白条纹球门 + 透明真实方格网
  function makeGoalMesh(netTex) {
    var T = window.THREE;
    var g = new T.Group();
    var redMat = new T.MeshStandardMaterial({ color: 0xff3b5c, roughness: 0.25, metalness: 0.1 });
    var whiteMat = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25, metalness: 0.1 });
    for (var side = -1; side <= 1; side += 2) {
      for (var seg = 0; seg < 4; seg++) {
        var post = new T.Mesh(new T.CylinderGeometry(0.11, 0.11, 0.48, 10), seg % 2 === 0 ? redMat : whiteMat);
        post.position.set(side * 1.38, 0.24 + seg * 0.48, 0); post.castShadow = true;
        g.add(post);
      }
    }
    var bar = new T.Mesh(new T.CylinderGeometry(0.11, 0.11, 2.94, 10), whiteMat);
    bar.rotation.z = Math.PI / 2; bar.position.set(0, 1.94, 0); bar.castShadow = true;
    g.add(bar);

    var netMat = new T.MeshBasicMaterial({ map: netTex, transparent: true, opacity: 0.92, side: T.DoubleSide });
    var backNet = new T.Mesh(new T.PlaneGeometry(2.76, 1.92), netMat); backNet.position.set(0, 0.96, -0.94);
    var topNet = new T.Mesh(new T.PlaneGeometry(2.76, 0.96), netMat); topNet.rotation.x = Math.PI / 2; topNet.position.set(0, 1.92, -0.47);
    var sideL = new T.Mesh(new T.PlaneGeometry(0.96, 1.92), netMat); sideL.rotation.y = Math.PI / 2; sideL.position.set(-1.38, 0.96, -0.47);
    var sideR = new T.Mesh(new T.PlaneGeometry(0.96, 1.92), netMat); sideR.rotation.y = Math.PI / 2; sideR.position.set(1.38, 0.96, -0.47);
    g.add(backNet, topNet, sideL, sideR);
    return g;
  }

  // 苔藓石柱与过岛桥
  function makeTotemGate() {
    var T = window.THREE;
    var gateGroup = new T.Group();
    var stoneMat = new T.MeshStandardMaterial({ color: 0x8594ac, roughness: 0.75 });
    var mossMat = new T.MeshStandardMaterial({ color: 0x4cc936, roughness: 0.45 });
    var whiteMat = new T.MeshBasicMaterial({ color: 0xffffff });
    var pupilMat = new T.MeshBasicMaterial({ color: 0x0f172a });
    var heights = [1.8, 2.1, 2.1, 1.8];
    var pillars = [];

    for (var i = 0; i < 4; i++) {
      var h = heights[i];
      var pillar = new T.Group();
      var body = new T.Mesh(new T.CylinderGeometry(0.46, 0.54, h, 16), stoneMat);
      body.position.y = h / 2; body.castShadow = true;
      var moss = new T.Mesh(new T.SphereGeometry(0.57, 16, 10).scale(1, 0.56, 1), mossMat);
      moss.position.y = h + 0.08;
      pillar.add(body, moss);
      for (var e = -1; e <= 1; e += 2) {
        var eye = new T.Mesh(new T.SphereGeometry(0.16, 10, 8), whiteMat);
        eye.position.set(e * 0.22, h * 0.64, 0.42);
        var pup = new T.Mesh(new T.SphereGeometry(0.08, 8, 6), pupilMat);
        pup.position.set(e * 0.22, h * 0.64, 0.55);
        pillar.add(eye, pup);
      }
      pillar.position.set((i - 1.5) * 1.18, 0, -8.5);
      gateGroup.add(pillar);
      pillars.push(pillar);
    }

    // 横向顶点着色，让桥面展开时彩带宽度保持不变。
    var bands = [0xff6067,0xffb739,0xffed87,0x55e8bf,0x54ceff,0x888cff,0xef95ff];
    var deck = new T.BoxGeometry(4.4,0.32,7.2,bands.length-1);
    var positions = deck.attributes.position, colors = [];
    for (var k = 0; k < positions.count; k++) {
      var band = Math.round((positions.getX(k)/4.4+0.5)*(bands.length-1));
      var tint = new T.Color(bands[band]).convertSRGBToLinear();
      colors.push(tint.r,tint.g,tint.b);
    }
    deck.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    var bridge = new T.Mesh(deck,new T.MeshBasicMaterial({ vertexColors: true }));
    bridge.position.set(0, -0.4, -11.6); bridge.visible = false;
    gateGroup.add(bridge);
    return { group: gateGroup, pillars: pillars, bridge: bridge };
  }

  MT.skyMeshes = {
    BADGE_HEX: BADGE_HEX,
    disposeObject3D: disposeObject3D,
    makeNetTexture: makeNetTexture,
    makeMushroom: makeMushroom,
    modelParts: modelParts,
    makePlayer: makePlayer,
    makePet: makePet,
    makeCritterMesh: makeCritterMesh,
    makeGoalMesh: makeGoalMesh,
    makeTotemGate: makeTotemGate
  };
})(window.MT = window.MT || {});
