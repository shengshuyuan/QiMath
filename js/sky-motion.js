/**
 * [INPUT]: 读取探险家与小龙的关节、怪物的 Blender 关节、玩家速度、命中时间、THREE 几何体与 MT.sound。
 * [OUTPUT]: MT.skyMotion 提供角色步态、脚步声和装备惯性、怪物咬合、蓄力与受击、攻击弧光和过门声画时序。
 * [POS]: 渲染器驱动关节。仅过岛期间由状态机调用过门轨迹。
 * [PROTOCOL]: Update this header on change, then check AGENTS.md
 */
(function (MT) {
  'use strict';

  function unit(t) { return Math.min(1, Math.max(0, t)); }
  function smooth(t) { t = unit(t); return t*t*(3-2*t); }
  function pulse(t, peak, end) {
    return t < peak ? smooth(t/peak) : 1-smooth((t-peak)/(end-peak));
  }

  // ---- 石门先打开，再从实际命中位置跑到桥面 ----
  var duration = 1.62;
  var leapAt = 0.82, leapLength = 0.72;
  function gateSounds(before, remaining) {
    if (!MT.sound) return;
    function cue(at, name) {
      if (before > duration-at && remaining <= duration-at) MT.sound.play(name);
    }
    cue(0.22,'gate');
    cue(leapAt,'bridge');
    cue(leapAt+leapLength,'arrive');
  }

  function crossGate(p, remaining, reduced) {
    if (!p.departure) p.departure = { x: p.x, y: p.y, z: p.z };
    var start = p.departure;
    var elapsed = duration - remaining;
    var run = unit((elapsed-0.22)/1.32);
    var arc = unit((elapsed-leapAt)/leapLength);
    var ease = smooth(run);
    p.x = start.x*(1-smooth(run*1.28));
    p.z = start.z + (-10.6-start.z)*ease;
    p.y = start.y*(1-smooth(elapsed/0.32)) + (reduced ? 0 : 6.8*arc*(1-arc));
    p.vy = !reduced && arc > 0 && arc < 1 ? 6.8*(1-2*arc)/leapLength : 0;
    p.speed = 6*run*(1-run)*Math.hypot(start.x, start.z+10.6)/1.32;
    p.ry = Math.atan2(start.x, start.z+10.6)*(1-smooth(run*1.4));
    p.dash = 0;
    p.victory = reduced ? 0 : pulse(arc, 0.45, 1);
    p.crossing = reduced ? 0 : smooth(run);
    p.fade = reduced ? 0 : smooth((elapsed-1.37)/0.25);
  }

  // ---- 每个场景复用一对弧光和一组放射状命中火花 ----
  function build(r) {
    var T = window.THREE;
    function effect(geometry, color) {
      var mesh = new T.Mesh(geometry, new T.MeshBasicMaterial({
        color: color, transparent: true, side: T.DoubleSide, depthWrite: false
      }));
      mesh.visible = false;
      r.worldGroup.add(mesh);
      return mesh;
    }
    var strip = [], rays = [];
    for (var i = 0; i < 32; i++) {
      var a = i/32, b = (i+1)/32;
      var u = a*2.6, v = b*2.6;
      var inner = 1-0.16*Math.sin(a*Math.PI), next = 1-0.16*Math.sin(b*Math.PI);
      var x = Math.cos(u), z = Math.sin(u), xx = Math.cos(v), zz = Math.sin(v);
      strip.push(x,0,z, xx,0,zz, inner*x,0,inner*z,
        inner*x,0,inner*z, xx,0,zz, next*xx,0,next*zz);
    }
    for (var j = 0; j < 11; j++) {
      var angle = j*Math.PI*2/11;
      var dx = Math.cos(angle), dy = Math.sin(angle), size = j%2 ? 1 : 0.74;
      rays.push(dx*0.46-dy*0.038, dy*0.46+dx*0.038, 0,
        dx*0.46+dy*0.038, dy*0.46-dx*0.038, 0, dx*size, dy*size, 0);
    }
    function triangles(points) {
      var geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.Float32BufferAttribute(points, 3));
      return geo;
    }
    r.slash = effect(triangles(strip), 0xfff8c5);
    r.edge = effect(r.slash.geometry, 0x66eaff);
    r.rays = effect(triangles(rays), 0xffef87);
    r.rays.material.depthTest = false;
    r.rays.renderOrder = 4;
    r.strikeAt = r.dashAt = r.jumpAt = -2;
    r.step = r.runBlend = r.previousDash = 0;
  }

  function attack(r, p, hit, dash) {
    var sweep = Math.min(hit, dash);
    var t = unit(sweep/0.25);
    var active = t < 1 && !r.reduceMotion;
    r.slash.visible = r.edge.visible = active;
    if (active) {
      var radius = 1.2 + t*0.78;
      r.slash.position.set(p.x, p.y+0.86+0.32*t, p.z);
      r.slash.rotation.set(0.33, r.player.rotation.y+1.62+2.5*t, -0.19, 'YXZ');
      r.slash.scale.setScalar(radius);
      r.slash.material.opacity = 1-t*t;
      r.edge.position.copy(r.slash.position);
      r.edge.rotation.copy(r.slash.rotation);
      r.edge.rotation.y -= 0.24;
      r.edge.scale.setScalar(radius+0.12);
      r.edge.material.opacity = 0.76*(1-t);
    }
    var flash = unit((r.time-r.hitTime)/0.29);
    r.rays.visible = r.pulse.visible && flash < 1 && !r.reduceMotion;
    if (r.rays.visible) {
      r.rays.position.copy(r.pulse.position);
      r.rays.position.y = 1.2;
      r.rays.quaternion.copy(r.camera.quaternion);
      r.rays.scale.setScalar(1.42 + 1.45*(1-Math.pow(1-flash,3)));
      r.rays.material.opacity = 1-flash*flash;
    }
  }

  // ---- 步幅、重心和摆臂共享相位。速度只改变姿态，不改变判定 ----
  function pose(r, p, dt, cheer, kickTime) {
    var d = r.dragon, quiet = r.reduceMotion, now = r.time;
    var air = unit(p.y*1.6);
    if (p.y > 0 && !r.wasAirborne && p.vy > 0) r.jumpAt = now;
    if (p.dash > r.previousDash) r.dashAt = now;
    r.previousDash = p.dash;
    if (r.wasAirborne && p.y <= 0 && !quiet) {
      r.landedAt = now;
      r.landing.position.set(p.x,0.07,p.z);
      r.weight = 0.55+0.45*unit(Math.abs(r.lastVy)/7);
    }
    r.lastVy = p.vy;
    r.wasAirborne = p.y > 0;
    var land = quiet ? 1 : unit((now-r.landedAt)/0.36);
    var weight = r.weight || 1;
    var compress = weight*(pulse(land,0.19,0.52)-0.28*pulse(land-0.4,0.25,0.6));
    r.landing.visible = land < 1 && !r.pulse.visible;
    r.landing.scale.setScalar(0.42 + weight*1.28*(1-(1-land)*(1-land)));
    r.landing.material.opacity = 0.68*(1-land)*(1-land);

    // 头两帧压低重心，脚底仍按物理轨迹离地。
    var brace = quiet ? 0 : 1-smooth((now-r.jumpAt)/0.075);
    var launch = quiet ? 0 : pulse(now-r.jumpAt,0.11,0.26);
    var tuck = quiet ? 0 : air*unit(0.8+p.vy/9);
    var reach = quiet ? 0 : air*unit(-p.vy/6);
    var hit = now-r.strikeAt, dash = now-r.dashAt;
    var punch = quiet ? 0 : 1-smooth(hit/0.24);
    var drive = quiet ? 0 : pulse(dash,0.045,0.33);
    var kick = quiet ? 0 : pulse(kickTime,0.12,0.37)-0.26*pulse(kickTime,0.038,0.09);
    var win = quiet ? 0 : p.victory || 0;
    r.runBlend += (unit(p.speed/6)-r.runBlend)*(1-Math.exp(-dt*18));
    var previousStep = r.step;
    r.step += dt*Math.min(21, p.speed*2.45);
    // 腿摆到前端时脚掌触地。只在跨过相位时发声。
    if (!quiet && MT.sound && p.speed>1.5 && !p.y && !p.dash && !p.crossing && !r.duelView &&
        Math.floor(previousStep/Math.PI+0.5)!==Math.floor(r.step/Math.PI+0.5)) {
      MT.sound.play('foot',0.46+0.39*r.runBlend);
    }
    var run = quiet ? 0 : r.runBlend*(1-air)*(1-drive);
    var stride = Math.sin(r.step)*run, bounce = Math.abs(stride);
    var swing = Math.cos(r.step)*run;
    var settle = quiet ? 0 : weight*pulse(land-0.1,0.2,0.67);
    var breath = quiet ? 0 : Math.sin(now*3.3)*(1-run);
    var squash = 0.12*brace + 0.16*compress - 0.10*launch + 0.09*punch;
    r.player.scale.set(1+squash*0.48,1-squash,1+squash*0.48).multiplyScalar(1.08);
    r.player.position.set(p.x,p.y*(1-brace)+0.18*cheer+0.075*bounce,p.z);
    d.body.position.y = 0.025*breath-0.06*compress;
    d.body.rotation.x = -0.135*run-0.3*drive-0.21*punch+0.16*kick+0.09*reach-0.09*compress-0.09*brace;
    d.body.rotation.y = stride*0.13 + 0.53*punch - kick*0.34;
    d.body.rotation.z = 0.07*stride - 0.17*kick + 0.14*win;
    if (!quiet && p.invuln > 0) d.body.rotation.z += Math.sin(now*22)*0.12;
    d.head.rotation.x = (r.greeting ? 0.62 : 0.04)+0.12*launch-0.16*reach-0.12*compress+0.04*breath;
    d.head.rotation.y = -d.body.rotation.y*0.64;
    d.head.rotation.z = -0.05*stride+0.04*breath-0.075*settle+0.09*win;
    var hip = d.explorer ? 0.583 : 0.5;
    d.legL.position.y = hip+0.13*Math.max(0,swing)+0.13*tuck;
    d.legR.position.y = hip+0.13*Math.max(0,-swing)+0.1*reach;
    d.legL.rotation.x = 0.74*stride - 0.78*tuck + 0.28*reach - 0.43*drive;
    d.legR.rotation.x = -0.74*stride + 1.35*kick + 0.58*tuck - 0.24*reach;
    d.armL.rotation.x = -0.64*stride - 0.67*drive - 0.38*punch + 0.43*kick+0.32*launch-0.28*reach;
    d.armR.rotation.x = 0.64*stride + 1.39*punch + 0.52*drive - 0.42*kick-0.33*launch+0.34*reach;
    var lift = Math.max(cheer*1.88, win*2.25, air*0.72) + 0.35*compress;
    d.armL.rotation.z = -(d.armR.rotation.z = lift);
    if (d.explorer) {
      d.head.rotation.x -= (r.greeting ? 0.19 : 0.055)+run*0.025;
      d.armR.rotation.z += 0.11+0.18*run;
      d.armL.rotation.z -= 0.11+0.18*run;
      d.armR.rotation.x += 0.42*punch - 0.1*reach;
      d.legR.rotation.x += 0.18*kick;
      d.body.rotation.y += 0.055*stride;
    } else {
      var flap = quiet ? 0 : Math.sin(now*4)*0.1+air*Math.sin(now*14)*0.42;
      d.wings[0].rotation.z = -(d.wings[1].rotation.z = -0.35*air-0.24*cheer+flap);
      d.wings[0].rotation.x = d.wings[1].rotation.x = -0.3+flap+0.55*launch;
      d.tail.rotation.y = 0.33+breath*0.19+run*Math.sin(r.step-0.7)*0.34-0.45*punch;
      d.tail.rotation.x = 0.25*launch-0.25*reach-0.29*compress;
    }
    d.scarf.rotation.x = -0.41*run-0.72*drive+0.18*breath+0.28*reach;
    d.scarf.rotation.y = stride*0.17-punch*0.38;
    d.scarf.rotation.z = -0.19*swing+0.31*launch-0.22*settle+0.27*win;
    var blink = quiet ? 0 : pulse(now%3.1-0.84,0.062,0.15);
    d.eyes[0].scale.y = d.eyes[1].scale.y = 1-0.93*blink;
    d.pack.rotation.x = 0.12*launch-0.11*settle+0.07*reach;
    d.pack.rotation.z = stride*0.12-swing*0.045;
    d.pack.position.y = 0.9+bounce*0.052+0.045*reach-0.052*settle;
    d.shield.visible = p.gift === 'shield';
    d.stars.visible = p.gift === 'star';
    if (d.shield.visible) {
      d.shield.quaternion.copy(r.player.quaternion).invert().multiply(r.camera.quaternion);
      d.shield.scale.setScalar(1+(quiet ? 0 : 0.026*Math.sin(now*4)));
    }
    if (d.stars.visible) {
      d.stars.rotation.y = quiet ? 0 : now*2.8;
      d.stars.rotation.z = 0.24;
    }
    attack(r,p,hit,dash);
  }

  // ---- 怪物的预警和受击共用关卡时钟，暂停时关节保持原位 ----
  function creature(cr, index, state, player, quiet) {
    var mesh = cr.mesh, rig = mesh.userData.face;
    var t = state.time, boss = rig.boss, phase = t*3.5+index*2.4;
    var hit = state.solvedAnim;
    var flight = hit && hit.flight || 0;
    var age = hit ? (hit.t-flight)*(flight ? 1.95 : 1) : -1;
    if (age<0) hit=null;
    var caster = !index && !(state.shock.bonus && state.shock.rewarded);
    var charge = caster && !hit && !state.shock.active ? smooth(1-state.shock.cooldown/0.62) : 0;
    var slam = caster && !hit && state.shock.active ? 1-smooth((state.shock.radius-0.8)/1.65) : 0;
    var reaction = hit ? 1-smooth(age/0.19) : 0;
    var flash = Math.max(reaction,charge*0.5);
    rig.material.emissive.setHex(hit ? 0xffd893 : boss ? 0xff361d : 0xffac14);
    rig.material.emissiveIntensity = quiet ? 0.24*flash : 0.74*flash;
    if (!boss && !index && !hit) cr.pos.x = cr.baseX + (quiet ? 0 : Math.sin(t*1.4)*1.5);
    var retreat = !quiet && hit ? smooth(age/0.45) : 0;
    var direction = hit ? Math.max(-1,Math.min(1,(cr.pos.x-hit.item.x)/3)) : 0;
    var vanish = quiet ? 0 : smooth((age-0.26)/0.31);
    var step = quiet || hit ? 0 : Math.sin(phase);
    var lift = !quiet && !hit ? Math.abs(step)*(boss ? 0.15 : 0.23) : 0;
    var squash = quiet ? 0 : 0.24*reaction + 0.17*charge - 0.14*slam - 0.19*pulse(age-0.05,0.14,0.35);
    var size = (boss ? 1.58 : index ? 1.08 : 1.39)*(1-vanish);
    mesh.visible = vanish < 1;
    mesh.scale.set(size*(1+squash*0.64),size*(1-squash),size*(1+squash*0.48));
    mesh.position.set(cr.pos.x+direction*retreat*1.35,(boss ? 1.12 : 0)+lift+retreat*1.75,cr.pos.z-retreat*1.35);
    if (cr.shadow) {
      cr.shadow.position.set(mesh.position.x,0.024,mesh.position.z);
      cr.shadow.material.opacity = (0.48-lift*0.59)*(1-retreat);
    }
    var look = Math.max(-1,Math.min(1,(player.x-cr.pos.x)/5));
    mesh.rotation.y = quiet ? 0 : 0.29*look+step*0.09+retreat*direction*1.3;
    mesh.rotation.z = quiet ? 0 : step*0.062 - direction*(0.21*reaction+retreat*0.79);
    mesh.rotation.x = quiet ? 0 : charge*0.2 - slam*0.18 - retreat*0.9;
    var blink = quiet || hit || charge ? 0 : pulse((t+index*1.35)%3.7-2.5,0.068,0.16);
    rig.mouth.scale.y = 1 + (quiet ? 0 : 0.48*slam+0.38*reaction+0.08*step-0.28*charge);
    // 嘴跟着飞来的方块张开，在接触帧收拢。下颌绕后缘旋转。
    var gape = quiet ? 0 : flight && !index && age<0 ? smooth(1+age/(flight*1.95)) :
      Math.max(0,0.75*slam+0.14*step+0.36*charge-0.15*reaction);
    var follow = quiet ? 0 : pulse(age-0.04,0.13,0.38);
    if (flight && !index && age>=0 && !quiet) gape = 1-smooth(age/0.078);
    if (rig.jaw) {
      rig.jaw.rotation.x = 0.32*gape;
      rig.jaw.position.y = 0.391+0.044*reaction-0.052*gape;
      rig.mouth.scale.y = 1+0.95*gape;
    }
    rig.mouth.position.y = 0.67 - (rig.mouth.scale.y-1)*(rig.jaw ? 0.145 : 0.09);
    for (var i = 0; i < rig.sides.length; i++) {
      var side = rig.sides[i], sign = side.sign;
      if (side.brow) {
        side.brow.rotation.z = sign*(0.18+0.23*charge-0.25*gape);
        side.brow.position.y = 1.46+0.074*gape-0.11*reaction;
      }
      side.fin.rotation.z = quiet ? 0 : sign*(0.28*Math.sin(t*8.4)+charge*0.56-reaction*0.57+follow*0.42);
      side.lid.scale.y = quiet ? 1 : 1-0.92*Math.max(blink,reaction);
      side.pupil.position.x = quiet ? 0 : look*0.048;
      side.glint.position.x = side.pupil.position.x+0.05;
      side.arm.rotation.x = quiet ? 0 : -0.4*charge+0.9*slam-0.69*follow;
      side.arm.rotation.z = sign*(0.35+(quiet ? 0 : 1.32*charge+1.45*reaction+retreat*1.55+step*sign*0.25));
      side.arm.position.y = 0.72+(quiet ? 0 : 0.43*charge-0.24*slam+0.28*reaction);
      side.foot.position.y = 0.12+Math.max(0,sign*step)*0.13;
      side.foot.rotation.x = -step*sign*0.39+retreat*0.82;
    }
  }

  MT.skyMotion = { creature: creature, build: build, pose: pose, crossGate: crossGate, gateSounds: gateSounds, duration: duration };
})(window.MT);
