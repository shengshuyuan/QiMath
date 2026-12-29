/**
 * [INPUT]: 读取 sky-duel 的回合、sky-renderer 的场景与 sky-motion 的关节。
 * [OUTPUT]: MT.skyDuelArt 创建光球、护盾、拖尾，驱动双人动作与战斗镜头。
 * [POS]: 所有新增物体挂在 modeGroup。换岛或重开时由渲染器统一释放。
 * [PROTOCOL]: Update this header on change, then check AGENTS.md
 */
(function (MT) {
  'use strict';
  var hot = 0xff542c, ice = 0x16e7ff, gold = 0xffbf12;
  function clamp(t) { return Math.max(0,Math.min(1,t)); }
  function ease(t) { t = clamp(t); return t*t*(3-2*t); }
  function arc(t) { return Math.sin(Math.PI*clamp(t)); }

  function build(r,enemy) {
    var boss = enemy===2;
    var foe = r.spawnCritter(boss ? 'boss_main' : 'duelist',2.85,-0.38,'',enemy===1,false);
    if (!r.webgl) {
      foe.tag.el.textContent = boss ? '👑' : '👾';
      foe.tag.el.className = 'sky-tag is-fb-emoji';
      return {foe:foe};
    }
    r.removeLabel(foe.id);
    var T = window.THREE, group = new T.Group(), orb = new T.Group();
    r.modeGroup.add(group);
    group.add(orb);
    function fx(parent,geometry,color,alpha) {
      var obj = new T.Mesh(geometry,new T.MeshBasicMaterial({
        color:color,transparent:true,opacity:alpha,depthWrite:false,side:T.DoubleSide
      }));
      parent.add(obj);
      return obj;
    }
    function ring(parent,radius,width,color) {
      return fx(parent,new T.TorusGeometry(radius,width,6,56),color,0.96);
    }
    var ball = new T.SphereGeometry(1,24,16);
    var core = fx(orb,ball,0xfff8c9,1);
    core.scale.setScalar(0.33);
    core.renderOrder = 3;
    var shell = fx(orb,ball,hot,0.82);
    shell.scale.setScalar(0.44);
    var glow = new T.Sprite(new T.SpriteMaterial({map:r.falloff,color:hot,depthWrite:false,
      transparent:true,blending:T.AdditiveBlending}));
    glow.scale.setScalar(3.9);
    orb.add(glow);
    var orbits = [ring(orb,0.65,0.03,0xfffbce),ring(orb,0.82,0.026,hot)];
    var sparks = [], tail = [];
    var shard = new T.OctahedronGeometry(1);
    for (var i=0;i<12;i++) {
      var spark = fx(orb,shard,0xfff8a5,1);
      spark.scale.set(0.053,0.123,0.053);
      sparks.push(spark);
      tail.push(fx(group,ball,hot,0.51-i*0.038));
    }
    var satellites = [-1,1].map(function () {
      var mote = fx(group,ball,0xffed7a,1);
      mote.scale.setScalar(0.19);
      return mote;
    });
    var guard = new T.Group();
    guard.position.set(-1.58,1.55,0.43);
    guard.rotation.y = 0.9;
    group.add(guard);
    ring(guard,1,0.053,0xc9ffff);
    ring(guard,0.86,0.029,ice);
    fx(guard,new T.CircleGeometry(1,6),ice,0.29);
    var shock = ring(group,1,0.048,ice);
    var mark = ring(group,1.04,0.045,hot);
    mark.rotation.x = Math.PI/2;
    mark.position.set(2.85,0.052,-0.38);
    return {foe:foe,enemy:enemy,satellites:satellites,orb:orb,guard:guard,shock:shock,core:core,shell:shell,
      orbits:orbits,glow:glow,sparks:sparks,tail:tail,mark:mark};
  }

  function hit(r,turn,quiet) {
    if (!r.webgl || quiet) return;
    var x = turn.correct ? 2.66 : -2.66;
    var color = turn.correct ? (turn.combo ? gold : ice) : hot;
    if (turn.correct) r.celebrate(x,0,false);
    r.burstParticles(x,1.42,0,color,turn.combo ? 26 : 14);
    r.burstParticles(x,1.48,0,0xfffbd4,9);
  }

  // 飞行前段收向龙爪。触盾后反向加速，尾迹按前几个采样点重建。
  function path(pos,t,turn,quiet) {
    var progress = 1-turn.left/turn.limit;
    var origin = 0.99 - 1.91*progress*progress;
    var height = 1.62+0.45*arc(progress)-0.24*progress;
    if (quiet) { pos.set(0,1.89,0); return; }
    if (t<=0) { pos.set(origin,height,0.23); return; }
    if (turn.correct && t>0.18) {
      var u = clamp((t-0.18)/(turn.impactAt-0.18));
      pos.set(-1.57+4.24*u,1.55+arc(u)*(turn.combo ? 0.82 : 0.3),0.42-u*0.62);
    } else {
      var v = ease(t/(turn.correct ? 0.18 : turn.impactAt));
      pos.set(origin+((turn.correct ? -1.57 : -2.67)-origin)*v,
        height+(1.55-height)*v+0.2*arc(v),0.23+v*0.19);
    }
  }

  function spell(v,t,quiet) {
    var d = v.turn, a = d.age, contact = a-d.impactAt;
    var back = d.correct && a>=0.18;
    var color = back ? (d.combo ? gold : ice) : hot;
    var charge = 1-d.left/d.limit;
    v.orb.visible = contact < 0;
    path(v.orb.position,a,d,quiet);
    v.orb.scale.setScalar((back ? (d.combo ? 1.53 : 1.1) : 0.63+0.48*charge) +
      (quiet ? 0 : 0.048*Math.sin(t*8)));
    v.glow.material.color.setHex(color);
    v.shell.material.color.setHex(color);
    v.orbits[1].material.color.setHex(color);
    v.orbits[0].rotation.set(1.19,0,t*3,'ZXY');
    v.orbits[1].rotation.set(0.68,-0.67,-t*2,'ZXY');
    v.mark.scale.setScalar(1.02+charge*0.43);
    v.mark.material.opacity = 0.26+charge*0.56;
    v.mark.visible = !d.defeated;
    for (var i=0;i<v.sparks.length;i++) {
      var spark = v.sparks[i], angle = i*2.4+t*2.2;
      var rad = 0.62+(1-(t*1.4+i*0.27)%1)*0.59;
      spark.position.set(Math.cos(angle)*rad,Math.sin(angle)*rad,Math.cos(angle*3)*0.33);
      spark.rotation.z = angle-Math.PI/2;
      var tail = v.tail[i];
      var sample = a-(i+1)*0.011;
      tail.visible = !quiet && sample>0 && sample<d.impactAt;
      if (tail.visible) {
        path(tail.position,sample,d,false);
        tail.scale.setScalar((0.36-0.025*i)*(d.combo ? 1.48 : 1));
        tail.material.color.setHex(color);
      }
    }
    v.satellites.forEach(function (mote,i) {
      mote.visible = !!d.combo && back && contact<0 && !quiet;
      if (!mote.visible) return;
      var split = (i ? 1 : -1)*arc((a-0.18)/(d.impactAt-0.18));
      mote.position.copy(v.orb.position);
      mote.position.y += split*1.04;
      mote.position.z += split*0.72;
    });
    v.guard.visible = !!d.correct && a<0.44 && !quiet;
    v.guard.scale.setScalar(arc(a/0.44)*1.14);
    v.shock.visible = !quiet && contact>=0 && contact<0.32;
    v.shock.position.set(d.correct ? 2.65 : -2.65,1.52,0.8);
    v.shock.rotation.x = -0.32;
    v.shock.material.color.setHex(color);
    v.shock.scale.setScalar(0.27+2.05*ease(contact/0.32));
    v.shock.material.opacity = 1-clamp(contact/0.32);
  }

  function frame(r,quiet) {
    var v = r.duelView, d = v.turn, a = d.age, t = quiet ? 0 : r.time;
    var contact = a-d.impactAt;
    var recoil = quiet ? 0 : arc(contact/0.39);
    var charge = ease(1-d.left/d.limit);
    var push = quiet ? 0 : arc(a/0.45);
    var foe = v.foe, mesh = foe.mesh;
    // 复用眨眼、振翅、蓄力和落拳。战斗站位与巡逻分离。
    MT.skyMotion.creature(foe,0,{
      time:t, shock:{active:a>0, cooldown:(1-charge)*0.62, radius:0.8+a*7}
    },{x:-2.85},quiet);
    var defeat = d.defeated ? (quiet ? 1 : ease(contact/0.54)) : 0;
    var hit = d.correct ? recoil : 0;
    if (!quiet && d.correct && a>0.12 && a<0.19) r.strikeAt = t;
    var size = (v.enemy===2 ? 1.57 : 1.5)*(1-defeat);
    mesh.scale.set(size*(1+hit*0.16),size*(1-hit*0.25),size);
    mesh.position.set(2.85+0.44*hit-(!d.correct ? push*0.42 : 0),
      0.055+0.14*Math.abs(Math.sin(t*3))+hit*0.42+defeat*1.2,-0.38);
    mesh.rotation.set(-0.08+hit*0.3,-0.58+defeat*3,-0.26*hit);
    foe.shadow.position.x = mesh.position.x;
    foe.shadow.material.opacity = 0.45*(1-defeat);
    foe.mesh.userData.face.sides.forEach(function (s) {
      s.lid.scale.y *= 1-0.94*hit;
    });
    var hero = r.player, rig = r.dragon;
    var lunge = d.correct ? push : 0;
    var hurt = d.correct ? 0 : recoil;
    hero.rotation.y = -2.28+0.49*lunge;
    hero.position.x += 0.64*lunge-0.62*hurt;
    hero.position.y += (d.combo ? 0.59 : 0.22)*lunge+0.25*hurt;
    r.footShadow.position.x = hero.position.x;
    if (d.combo && !quiet) rig.body.rotation.y += Math.PI*2*ease(a/0.44);
    rig.body.rotation.z += hurt*0.38-lunge*0.17;
    rig.body.rotation.y += lunge*0.45;
    rig.armR.rotation.x += lunge*1.55+charge*0.5;
    rig.armL.rotation.x += lunge*0.8+charge*0.5;
    rig.head.rotation.x += 0.18+hurt*0.34;
    rig.eyes.forEach(function (eye) { eye.scale.y *= 1-hurt*0.95; });
    spell(v,t,quiet);

    var camera = r.camera;
    var distance = Math.max(8.15,11.62/camera.aspect)/(2*Math.tan(camera.fov*Math.PI/360));
    var kick = quiet ? 0 : Math.exp(-Math.max(0,contact)*13)*Math.sin(Math.max(0,contact)*47);
    var z = distance*(1-0.045*push-0.052*recoil);
    var targetY = 1.25-distance*0.055;
    camera.position.set(kick*0.16,targetY+z*0.36+kick*0.13,z*0.933);
    camera.lookAt(0,targetY,0);
  }

  MT.skyDuelArt = {build:build,frame:frame,hit:hit};
})(window.MT);
