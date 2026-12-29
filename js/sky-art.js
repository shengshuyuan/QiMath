/**
 * [INPUT]: 读取 THREE、MT.skyExplorer、MT.skyCastParts 与 MT.skyMeshes.modelParts。
 * [OUTPUT]: MT.skyArt 构造宝箱、图腾、数字方块、水晶、足球、风车和柔光纹理。
 * [POS]: sky-renderer 负责挂载和释放。sky-modes 驱动宝箱铰链。
 * [PROTOCOL]: Update this header on change, then check AGENTS.md
 */
(function (MT) {
  'use strict';

  function part(parent, shape, material, x, y, z) {
    var mesh = new window.THREE.Mesh(shape, material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }

  function chest(hex) {
    var T = window.THREE, box = new T.Group(), lid = new T.Group();
    var attach = MT.skyMeshes.modelParts(MT.skyCastParts,hex);
    attach(box,'case');
    attach(box,'caseTint');
    lid.position.set(0,0.19,-0.59);
    attach(lid,'cover');
    attach(lid,'coverTint');
    box.add(lid);
    box.userData.lid = lid;
    return box;
  }

  function prop(name, hex) {
    var group = new window.THREE.Group();
    var attach = MT.skyMeshes.modelParts(MT.skyCastParts,hex);
    attach(group,name);
    if (hex !== undefined) attach(group,name+'Tint');
    return group;
  }

  // 正面保留一块完整读数区。按钮由渲染器投影，跟随方块一起抛出。
  function block(index,digits) {
    var T=window.THREE, g=new T.Group();
    var hex=[0xffae1a,0x38dd9f,0x6aaaff][index%3];
    var w=1.59+0.34*Math.max(0,digits-2);
    var shell=new T.MeshStandardMaterial({color:hex,emissive:hex,emissiveIntensity:0.14,roughness:0.35});
    var bevel=new T.MeshStandardMaterial({color:0xfffbe8,roughness:0.38});
    var core=part(g,MT.skyExplorer.rounded(w,1.49,1.38,0.22),shell,0,0,0);
    core.castShadow=true;
    part(g,MT.skyExplorer.rounded(w-0.17,1.30,0.17,0.082),bevel,0,0,0.632);
    part(g,MT.skyExplorer.rounded(w-0.25,1.21,0.16,0.076),shell,0,0,0.665);
    var cap=part(g,MT.skyExplorer.rounded(w-0.39,0.053,0.92,0.026),bevel,0,0.737,0);
    cap.material=new T.MeshStandardMaterial({color:new T.Color(hex).lerp(new T.Color(0xffffff),0.42)});
    g.userData.block=true;
    g.rotation.x=-0.36;
    return g;
  }

  function crystal(hex) { return prop('jewel',hex); }
  function pad(hex) { return prop('plinth',hex); }
  function ball() { return prop('ball'); }

  function mill(parent) {
    var T = window.THREE, tower = new T.Group(), rotor = new T.Group();
    var plaster = new T.MeshStandardMaterial({color:0xffedc0});
    var roof = new T.MeshStandardMaterial({color:0xd23d1b});
    var wood = new T.MeshStandardMaterial({color:0x652e1a});
    part(tower,new T.CylinderGeometry(0.78,1.12,3.1,16),plaster,0,1.55,0);
    part(tower,new T.ConeGeometry(1.25,1.6,16),roof,0,3.8,0);
    part(tower,new T.CylinderGeometry(1.18,1.18,0.18,16),wood,0,3,0);
    part(tower,new T.BoxGeometry(0.55,1,0.2),wood,0,0.52,1.06);
    rotor.position.set(0,2.72,1.35);
    tower.add(rotor);
    for (var i=0; i<4; i++) {
      var sail = new T.Group();
      sail.rotation.z = i*Math.PI/2;
      part(sail,new T.BoxGeometry(0.13,2.15,0.14),wood,0,1.06,0);
      part(sail,new T.BoxGeometry(0.44,1.44,0.1),plaster,0.22,1.42,0);
      part(sail,new T.BoxGeometry(0.45,0.18,0.12),roof,0.22,1.94,0);
      rotor.add(sail);
    }
    part(rotor,new T.SphereGeometry(0.3,12,8),roof,0,0,0.08);
    tower.position.set(17.95,-4.25,-10.65);
    tower.rotation.y = -0.42;
    tower.scale.setScalar(1.16);
    parent.add(tower);
    return rotor;
  }

  function falloff() {
    var T = window.THREE, pixels = new Uint8Array(64*64*4);
    for (var i=0; i<4096; i++) {
      var d = Math.hypot(i%64-31.5,Math.floor(i/64)-31.5)/32;
      pixels.fill(255,i*4,i*4+3);
      pixels[i*4+3] = 255*Math.pow(Math.max(0,1-d*d),3);
    }
    var map = new T.DataTexture(pixels,64,64,T.RGBAFormat);
    map.magFilter = map.minFilter = T.LinearFilter;
    map.needsUpdate = true;
    return map;
  }

  MT.skyArt = {block:block, ball:ball, chest:chest, crystal:crystal, pad:pad, mill:mill, falloff:falloff};
})(window.MT = window.MT || {});
