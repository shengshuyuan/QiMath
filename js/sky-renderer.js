/**
 * [INPUT]: 读取 THREE、MT.skyDuelArt、MT.skyMotion、MT.skyArt、MT.skyLandscape、MT.skyMeshes 和游戏状态。
 * [OUTPUT]: 提供 MT.skyRenderer 场景、角色切换、开场迎宾、萌怪分型与投影、命中镜头、过门光效和目标定位。
 * [POS]: 连接游戏循环和 WebGL。不可用时启用简化视图。
 * [PROTOCOL]: Update this header on change, then check AGENTS.md
 */
(function (MT) {
  'use strict';

  var THEMES = [
    { name: '晴空云海', skyTop: '#389BFF', skyBot: '#C4E6FF', fog: 0xbfe2ff, sun: 0xfff5d4, turf: 0xf1ffde },
    { name: '翡翠晨曦', skyTop: '#24B0D6', skyBot: '#C5F5ED', fog: 0xbff0e6, sun: 0xfff7df, turf: 0x85ebfa },
    { name: '琥珀晚霞', skyTop: '#F96B48', skyBot: '#FFD4A0', fog: 0xffca96, sun: 0xffcc80, turf: 0xffd6ae },
    { name: '极光星夜', skyTop: '#243280', skyBot: '#6C5CE7', fog: 0x4c4aa6, sun: 0xdcd7ff, turf: 0xa2cfee }
  ];

  function probeWebGL() {
    try {
      var c = document.createElement('canvas');
      var gl = c.getContext('webgl2', { antialias: true }) ||
        c.getContext('webgl', { antialias: true }) ||
        c.getContext('experimental-webgl');
      if (!gl) return false;
      var lose = gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
      return true;
    } catch (e) {
      return false;
    }
  }

  function SkyRenderer(container, labelLayer, initCosmetics) {
    this.container = container;
    this.labelLayer = labelLayer;
    this.webgl = false;
    this.disposed = false;
    this.width = container.clientWidth || 800;
    this.height = Math.max(240, container.clientHeight || 520);
    this.time = 0;
    this.shake = 0;
    this.wildMode = false;
    this.themeIdx = 0;
    this.labels = [];
    this.particles = [];
    this.gems = [];
    this.totemGate = [];
    this.gateOpen = 0;
    this.gateTarget = 0;
    this.petPos = { x: 0.55, y: 0, z: 5.5 };
    this.fairyPos = { x: -1.94, y: 1.8, z: 3.4 };
    this._sharedPool = new Set();
    this._particleMats = {};
    this._initCosmetics = initCosmetics || { hat: 'redcap', pet: 'bunny', petLevel: 1 };
    this._init();
  }

  SkyRenderer.prototype._init = function () {
    var T = window.THREE;
    if (!T || !probeWebGL()) { this._initFallback(); return; }
    try {
      this.renderer = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.setSize(this.width, this.height);
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = T.PCFSoftShadowMap;
      this.renderer.domElement.className = 'sky-canvas';
      this.container.innerHTML = '';
      this.container.appendChild(this.renderer.domElement);
      this.webgl = true;
    } catch (e) {
      this._initFallback();
      return;
    }

    var scene = this.scene = new T.Scene();
    scene.fog = new T.Fog(THEMES[0].fog, 29, 59);

    var aspect = this.width / this.height;
    this.camera = new T.PerspectiveCamera(aspect < 1 ? 56 : 42, aspect, 0.5, 160);
    this.camera.position.set(0, aspect < 1 ? 14.8 : 15.4, 19.5);

    // 浓郁通透阳光布光：主光强投影 + 适度冷蓝暗部 + 清脆高光
    this.hemiLight = new T.HemisphereLight(0xc4e2ff, 0xffebcf, 0.72);
    scene.add(this.hemiLight);

    this.sunLight = new T.DirectionalLight(0xfff1cc, 0.71);
    this.sunLight.position.set(-13, 24, 7);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 1024;
    this.sunLight.shadow.mapSize.height = 1024;
    this.sunLight.shadow.camera.near = 4;
    this.sunLight.shadow.camera.far = 55;
    var d = 14;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.00035;
    this.sunLight.shadow.normalBias = 0.024;
    scene.add(this.sunLight);

    var rimLight = new T.DirectionalLight(0xfff6de, 0.30);
    rimLight.position.set(10, 8, -14);
    scene.add(rimLight);

    // 共享资源池（零泄漏复用粒子几何与球网贴图）
    this._particleGeo = new T.DodecahedronGeometry(0.16, 0);
    this._netTex = MT.skyMeshes.makeNetTexture();
    this._sharedPool.add(this._particleGeo);
    this._sharedPool.add(this._netTex);

    this.worldGroup = new T.Group();
    scene.add(this.worldGroup);
    this.modeGroup = new T.Group();
    this.worldGroup.add(this.modeGroup);
    this.particleGroup = new T.Group();
    this.worldGroup.add(this.particleGroup);

    this.grassMat = MT.skyLandscape.build(scene,this.worldGroup);
    this._buildIslandProps();
    this._buildBalloon();
    this.rotor = MT.skyArt.mill(scene);
    this._buildEffects();

    var gate = MT.skyMeshes.makeTotemGate();
    this.totemGate = gate.pillars;
    this.rainbowBridge = gate.bridge;
    this.worldGroup.add(gate.group);

    this._buildFairy();
    this._buildShockwaveRing();
    this.setCosmetics(this._initCosmetics.hat, this._initCosmetics.pet, this._initCosmetics.petLevel, null, this._initCosmetics.avatar);
    this.setTheme(0);
  };

  SkyRenderer.prototype._initFallback = function () {
    this.webgl = false;
    this.container.innerHTML =
      '<div class="sky-fallback" aria-label="云海冒险 2.5D 视图">' +
      '<div class="sky-fb-island"><div class="sky-fb-player" id="sky-fb-player">🧢</div></div>' +
      '</div>';
    this.fbPlayer = this.container.querySelector('#sky-fb-player');
  };

  SkyRenderer.prototype._buildIslandProps = function () {
    var T = window.THREE;
    var island = new T.Group();
    [[-6.7,4.2],[6.7,3.8],[-7.1,3.85],[5.9,-2.3]].forEach(function (pt) {
      var prop = MT.skyMeshes.makeMushroom();
      prop.position.set(pt[0],0,pt[1]);
      island.add(prop);
    });

    // 漂浮的魔法星尘光点（增添 奇幻空岛纵深感）
    var dustGeo = new T.OctahedronGeometry(0.11);
    var dustMat = new T.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.78 });
    this.dusts = [];
    for (var di = 0; di < 14; di++) {
      var dm = new T.Mesh(dustGeo, dustMat);
      var da = (di / 14) * Math.PI * 2;
      dm.position.set(Math.cos(da) * (5 + (di % 4) * 1.4), 1.4 + (di % 3) * 0.9, Math.sin(da) * (5 + (di % 3) * 1.3));
      dm.userData = { baseY: dm.position.y, phase: di * 0.9 };
      island.add(dm);
      this.dusts.push(dm);
    }

    this.worldGroup.add(island);
  };

  SkyRenderer.prototype._buildBalloon = function () {
    var T = window.THREE;
    var balloon = new T.Group();
    var env = new T.Mesh(new T.SphereGeometry(1.7, 32, 16), new T.MeshStandardMaterial({ vertexColors:true }));
    env.scale.set(1, 1.18, 1);
    var bands = [], uv = env.geometry.attributes.uv;
    for (var j=0; j<uv.count; j++) {
      var red = Math.round(uv.getX(j)*32)%8 < 4;
      bands.push(1,red ? 0.13 : 0.88,red ? 0.09 : 0.57);
    }
    env.geometry.setAttribute('color',new T.Float32BufferAttribute(bands,3));
    var basket = new T.Mesh(new T.BoxGeometry(0.75, 0.6, 0.75), new T.MeshLambertMaterial({ color: 0xa16207 }));
    basket.position.y = -2.4;
    balloon.add(env, basket);
    balloon.scale.setScalar(0.66);
    balloon.position.set(-6.4, 1.1, -15);
    this.balloon = balloon;
    this.scene.add(balloon);
  };

  SkyRenderer.prototype._groundShadow = function (parent, size) {
    var T = window.THREE;
    var mat = new T.MeshBasicMaterial({map:this.falloff, transparent:true, depthWrite:false, color:0x17162e, opacity:0.44});
    var blob = new T.Mesh(new T.PlaneGeometry(size, size), mat);
    blob.rotation.x = -Math.PI/2;
    parent.add(blob);
    return blob;
  };

  SkyRenderer.prototype._buildEffects = function () {
    var T = window.THREE;
    this.falloff = MT.skyArt.falloff();
    this._sharedPool.add(this.falloff);
    this.footShadow = this._groundShadow(this.worldGroup, 2.45);
    this.petShadow = this._groundShadow(this.worldGroup, 1.12);
    this.pulse = new T.Mesh(new T.RingGeometry(0.94,1,48),
      new T.MeshBasicMaterial({color:0xfff7a1,transparent:true,depthWrite:false}));
    this.pulse.rotation.x = -Math.PI/2;
    this.pulse.visible = false;
    this.aim = this.pulse.clone();
    this.aim.material = this.pulse.material.clone();
    this.aim.material.color.setHex(0xffdd42);
    this.landing = this.pulse.clone();
    this.landing.material = this.pulse.material.clone();
    this.landing.material.color.setHex(0xfffbe5);
    this.worldGroup.add(this.pulse, this.aim, this.landing);
    MT.skyMotion.build(this);
    this.hitTime = this.shakeAt = -2;
    this.fade = 0;
  };

  SkyRenderer.prototype.celebrate = function (x,z,melee) {
    if (!this.webgl || this.reduceMotion) return;
    if (melee) this.strikeAt = this.time;
    this.greeting = false;
    this.pulse.position.set(x,0.12,z);
    this.pulse.visible = true;
    this.hitTime = this.time;
  };

  SkyRenderer.prototype._buildFairy = function () {
    var T = window.THREE;
    var g = new T.Group();
    var core = new T.Mesh(new T.SphereGeometry(0.24, 10, 8), new T.MeshLambertMaterial({ color: 0xfde047, emissive: 0xf59e0b, emissiveIntensity: 0.5 }));
    var glow = new T.Sprite(new T.SpriteMaterial({map:this.falloff,color:0xffc83b,opacity:0.58,blending:T.AdditiveBlending,depthWrite:false}));
    glow.scale.set(1.55,1.55,1);
    g.add(glow);
    var wingGeo = new T.SphereGeometry(0.2,10,6).scale(1,0.51,0.22);
    var wingMat = new T.MeshBasicMaterial({ color: 0xffffff, side: T.DoubleSide, transparent: true, opacity: 0.85 });
    this.fairyWingL = new T.Mesh(wingGeo, wingMat); this.fairyWingL.position.set(-0.26, 0.06, 0);
    this.fairyWingR = new T.Mesh(wingGeo, wingMat); this.fairyWingR.position.set(0.26, 0.06, 0);
    g.add(core, this.fairyWingL, this.fairyWingR);
    this.fairy = g;
    this.worldGroup.add(g);
  };

  // Boss 岛地面扩散冲击波（需按空格跳跃躲避，赋予跳跃键真实玩法价值！）
  SkyRenderer.prototype._buildShockwaveRing = function () {
    var T = window.THREE;
    // 金环显示拾取机会，红环提示起跳。两者共用物理圆心。
    this.shockRing = new T.Mesh(new T.PlaneGeometry(20,20), new T.ShaderMaterial({
      uniforms: { radius: { value: 0 }, center: { value: new T.Vector2() }, bonus: { value: 0 } },
      transparent: true, depthWrite: false,
      vertexShader: [
        'varying vec2 ground;',
        'void main(){',
        '  ground = position.xy;',
        '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform float radius, bonus;',
        'uniform vec2 center;',
        'varying vec2 ground;',
        'void main(){',
        '  float d = abs(length(ground-center)-radius);',
        '  float rim = smoothstep(0.36,0.51,d);',
        '  float alpha = (0.34+rim*0.66)*(1.-smoothstep(0.52,0.59,d));',
        '  alpha *= 1.-smoothstep(8.2,9.0,length(ground));',
        '  vec3 gold = mix(vec3(1.,.58,.02),vec3(1.,1.,.65),rim);',
        '  vec3 color = mix(vec3(1.,0.06+rim*0.21,0.07),gold,bonus);',
        '  gl_FragColor = vec4(color,alpha);',
        '}'
      ].join('\n')
    }));
    this.shockRing.rotation.x = -Math.PI / 2;
    this.shockRing.position.set(0, 0.09, 0);
    this.shockRing.visible = false;
    this.worldGroup.add(this.shockRing);
  };

  /* ==============================================================
     外部 API：主题、换装、实体生成、粒子、标签投影
     ============================================================== */
  SkyRenderer.prototype.setTheme = function (idx,mode) {
    this.themeIdx = idx % THEMES.length;
    var th = THEMES[this.themeIdx];
    this.container.style.setProperty('--sky-top', th.skyTop);
    this.container.style.setProperty('--sky-bottom', th.skyBot);
    this.container.style.setProperty('--sky-tint', [0.05,0.12,0.22,0.44][this.themeIdx]);
    if (!this.webgl) return;
    if (this.grassMat.userData.path) this.grassMat.userData.path.value = mode==='soccer' ? 0.9 : 0;
    this.scene.fog.color.setHex(th.fog);
    this.sunLight.color.setHex(th.sun);
    this.sunLight.intensity = [0.88,0.82,0.84,0.67][this.themeIdx];
    this.hemiLight.color.setHex([0xc4e2ff,0xc9fff9,0xffd5ce,0x92a9ff][this.themeIdx]);
    this.grassMat.color.setHex(th.turf);
    this.fieldColor = th.turf;
  };

  SkyRenderer.prototype.setTrail = function (trailId) {
    this.trailId = trailId || 'star';
    this._trailAcc = 0;
  };

  SkyRenderer.prototype.setCosmetics = function (hatId, petId, petLevel, trailId, avatar) {
    this.setTrail(trailId);
    if (!this.webgl) return;
    if (this.player) {
      this.worldGroup.remove(this.player);
      MT.skyMeshes.disposeObject3D(this.player, this._sharedPool);
    }
    var pObj = MT.skyMeshes.makePlayer(hatId,avatar);
    this.player = pObj.root;
    this.dragon = pObj;
    this.landedAt = this.kickedAt = this.jumpAt = -2;
    this.wasAirborne = false;
    this.greeting = true;
    this.wildAura = pObj.wildAura;
    this.worldGroup.add(this.player);

    if (this.pet) {
      this.worldGroup.remove(this.pet);
      MT.skyMeshes.disposeObject3D(this.pet, this._sharedPool);
    }
    this.pet = MT.skyMeshes.makePet(petId, petLevel || 1);
    this.worldGroup.add(this.pet);
  };

  SkyRenderer.prototype.clearModeObjects = function () {
    this.duelView = null;
    if (this.webgl) {
      while (this.modeGroup.children.length) {
        var ch = this.modeGroup.children[0];
        this.modeGroup.remove(ch);
        MT.skyMeshes.disposeObject3D(ch, this._sharedPool);
      }
      if (this.shockRing) this.shockRing.visible = false;
    }
    if (this.webgl) {
      this.pulse.visible = this.aim.visible = this.landing.visible = false;
      this.strikeAt = this.kickedAt = this.dashAt = this.hitTime = -2;
      this.rays.visible = this.slash.visible = this.edge.visible = false;
      this.aimedAt = null;
    }
    if (this.grassMat) this.grassMat.color.setHex(this.fieldColor);
    this.gems = [];
    this.labels = [];
    if (this.labelLayer) this.labelLayer.innerHTML = '';
  };

  SkyRenderer.prototype.addLabel = function (id, text, styleClass, worldPos, yOffset, targetId) {
    var el = document.createElement(targetId ? 'button' : 'div');
    if (targetId) {
      el.type = 'button';
      el.dataset.targetId = targetId;
    }
    el.className = 'sky-tag ' + (styleClass || '');
    el.textContent = text;
    if (this.labelLayer) this.labelLayer.appendChild(el);
    var rec = { id: id, el: el, worldPos: worldPos, yOffset: yOffset || 1.8 };
    this.labels.push(rec);
    return rec;
  };

  SkyRenderer.prototype.removeLabel = function (id) {
    for (var i = this.labels.length - 1; i >= 0; i--) {
      if (this.labels[i].id === id) {
        if (this.labels[i].el && this.labels[i].el.parentNode) {
          this.labels[i].el.parentNode.removeChild(this.labels[i].el);
        }
        this.labels.splice(i, 1);
      }
    }
  };

  SkyRenderer.prototype.spawnCritter = function (id, x, z, labelText, isBounty, isBubble) {
    var pos = { x: x, y: 0, z: z };
    var mesh = null;
    if (this.webgl) {
      mesh = MT.skyMeshes.makeCritterMesh(isBounty, id === 'boss_main', isBubble);
      mesh.position.set(x, 0, z);
      var shadow = this._groundShadow(this.modeGroup, id === 'boss_main' ? 3.9 : 2.35);
      shadow.position.set(x,0.024,z);
      this.modeGroup.add(mesh);
    }
    var cls = isBubble ? 'is-bubble' : (isBounty ? 'is-bounty' : 'is-critter');
    var tag = this.addLabel(id, labelText, cls, pos, id === 'boss_main' ? 5.75 : isBubble ? 3.27 : 3.71);
    return { id: id, pos: pos, mesh: mesh, shadow: shadow, tag: tag, baseX: x };
  };

  SkyRenderer.prototype.spawnGoal = function (id, x, z, value, colorIdx) {
    var pos = { x: x, y: 0, z: z };
    var mesh = null;
    if (this.webgl) {
      this.grassMat.color.setHex(this.fieldColor).multiply(new window.THREE.Color(0x88dadb));
      mesh = MT.skyMeshes.makeGoalMesh(this._netTex);
      mesh.position.set(x, 0, z);
      this.modeGroup.add(mesh);
    }
    var tag = this.addLabel(id, String(value), 'is-goal is-clickable is-goal-' + (colorIdx % 3), pos, 2.95, id);
    return { id:id, pos:pos, mesh:mesh, tag:tag, value:value };
  };

  SkyRenderer.prototype.spawnSoccerBall = function (x, z) {
    var pos = { x: x, y: 0.42, z: z };
    var mesh = null;
    if (this.webgl) {
      var g = MT.skyArt.ball();
      g.position.set(x, 0.42, z);
      this.modeGroup.add(g);
      mesh = g;
    } else {
      this.addLabel('fb_ball', '⚽', 'is-fb-emoji', pos, 0.2);
    }
    return { pos: pos, mesh: mesh };
  };

  SkyRenderer.prototype.spawnBoxOrCrystal = function (id, x, z, value, kind, colorIdx) {
    var pos = { x: x, y: 0.58, z: z };
    var mesh = null;
    if (this.webgl) {
      var hex = MT.skyMeshes.BADGE_HEX[colorIdx % 4];
      var g;
      if (kind === 'crate') {
        g = MT.skyArt.chest(hex);
      } else if (kind === 'totem') {
        g = MT.skyArt.pad(hex);
        pos.y = 0.25;
      } else if (id.indexOf('cry_')===0) {
        g = MT.skyArt.block(colorIdx,String(value).length);
        pos.y=1.08;
        var ring=new window.THREE.Mesh(new window.THREE.RingGeometry(0.91,1.075,48),
          new window.THREE.MeshBasicMaterial({color:[0xffce46,0x62ffac,0x66caff][colorIdx%3],transparent:true,opacity:0.91}));
        ring.rotation.x=-Math.PI/2;
        ring.position.set(x,0.049,z);
        this.modeGroup.add(ring);
      } else {
        g = MT.skyArt.crystal(hex);
        pos.y = 1.05;
      }
      var shadow = this._groundShadow(this.modeGroup, kind === 'crystal' && !ring ? 1.7 : 2.8);
      shadow.position.set(x,0.025,z);
      g.position.set(x, pos.y, z);
      this.modeGroup.add(g);
      mesh = g;
    }
    var tag = this.addLabel(id, String(value), 'is-choice is-clickable is-goal-' + (colorIdx % 3), pos, kind === 'totem' ? 1.54 : kind === 'crate' ? 2.12 : 1.68, id);
    if (ring) {
      tag.el.classList.add('is-block');
      tag.el.dataset.digits=String(value).length;
      tag.worldPos=g.position;
      tag.yOffset=-0.13;
    }
    return { id:id, pos:pos, mesh:mesh, tag:tag, value:value, ring:ring };
  };

  // 支持地面与空中跳跃蓝宝石（空中宝石 y = 2.0，赋予跳跃键采集乐趣）
  SkyRenderer.prototype.spawnGems = function (specs) {
    this.gems = [];
    for (var i = 0; i < specs.length; i++) {
      var s = specs[i];
      var y = s.y || 0.72;
      var mesh = null;
      var gemId = 'gem_' + i;
      if (this.webgl) {
        var T = window.THREE;
        mesh = new T.Mesh(
          new T.OctahedronGeometry(0.32, 0),
          new T.MeshLambertMaterial({ transparent: y > 1.2, color: y > 1.2 ? 0xfacc15 : 0x38bdf8, emissive: y > 1.2 ? 0xd97706 : 0x0284c7, emissiveIntensity: 0.45 })
        );
        mesh.position.set(s.x, y, s.z);
        this.modeGroup.add(mesh);
      } else {
        this.addLabel(gemId, '💎', 'is-fb-emoji', { x: s.x, y: 0, z: s.z }, 0.2);
      }
      this.gems.push({ id: gemId, x: s.x, y: y, z: s.z, mesh: mesh, collected: false, air: y > 1.2 });
    }
  };

  SkyRenderer.prototype.burstParticles = function (x, y, z, colorHex, count) {
    if (!this.webgl) return;
    var T = window.THREE;
    if (this.reduceMotion) return;
    var key = String(colorHex || 0xfacc15);
    if (!this._particleMats[key]) {
      var mat = new T.MeshBasicMaterial({ color: colorHex || 0xfacc15 });
      this._particleMats[key] = mat;
      this._sharedPool.add(mat);
    }
    var n = Math.min(count || 14, 32);
    for (var i = 0; i < n; i++) {
      var m = new T.Mesh(this._particleGeo, this._particleMats[key]);
      m.position.set(x, y, z);
      var ang = Math.random() * Math.PI * 2;
      var spd = 2.2 + Math.random() * 4.2;
      this.particleGroup.add(m);
      this.particles.push({
        mesh: m,
        vx: Math.cos(ang) * spd, vy: 3.5 + Math.random() * 4.5, vz: Math.sin(ang) * spd,
        life: 0.7 + Math.random() * 0.3
      });
    }
  };

  SkyRenderer.prototype.setShockwave = function (radius, visible, ring) {
    if (!this.shockRing) return;
    this.shockRing.visible = !!visible;
    if (visible) {
      var u = this.shockRing.material.uniforms;
      u.radius.value = radius;
      u.center.value.set(ring.x,-ring.z);
      u.bonus.value = ring.bonus ? 1 : 0;
    }
  };

  SkyRenderer.prototype.triggerShake = function (amount) {
    this.shakeAt = this.time;
    this.shake = amount;
  };
  SkyRenderer.prototype.setGateOpen = function (open) {
    this.gateTarget = open ? 1 : 0;
    if (this.labelLayer) this.labelLayer.style.opacity = open ? '0' : '1';
    if (this.webgl) {
      this.modeGroup.position.y = 0;
      this.modeGroup.visible = true;
      if (open) this.setShockwave(0, false);
    }
    if (!open && this.fade && this.webgl) {
      this.camera.position.z = (this.width < this.height ? 19.2 : 20.65) + 0.94;
      this.petPos.x = 1.05; this.petPos.z = 5.8;
      this.fairyPos.x = -1.94; this.fairyPos.z = 3.65;
      this.gateOpen = 0;
    }
  };
  SkyRenderer.prototype.setWildMode = function (on) {
    this.wildMode = !!on;
    if (this.wildAura) this.wildAura.visible = this.wildMode;
  };

  SkyRenderer.prototype.resize = function () {
    this.width = this.container.clientWidth || 800;
    this.height = Math.max(240, this.container.clientHeight || 520);
    if (!this.webgl) return;
    var aspect = this.width / this.height;
    this.camera.aspect = aspect;
    this.camera.fov = aspect < 1 ? 56 : 42;
    this.camera.updateProjectionMatrix();
    this.labels.forEach(function (label) { label.halfWidth = 0; });
    this.renderer.setSize(this.width, this.height);
  };

  SkyRenderer.prototype.update = function (dt, playerState, reduceMotion, target) {
    this.time += dt;
    this.reduceMotion = reduceMotion;
    if (!this.webgl) {
      if (this.fbPlayer) {
        this.fbPlayer.style.left = (50 + (playerState.x / 8.5) * 42) + '%';
        this.fbPlayer.style.top = (50 + (playerState.z / 7.5) * 40) + '%';
      }
      this._projectLabelsFallback();
      return;
    }

    if (this.player) {
      var air = Math.min(1,playerState.y);
      this.aim.visible = !!target;
      if (target) {
        this.aim.position.set(target.x,0.09,target.z);
        this.aim.scale.setScalar(target.radius + (reduceMotion ? 0 : Math.sin(this.time*10)*0.09));
        if (target !== this.aimedAt && target.id.indexOf('goal_') === 0) {
          this.kickedAt = this.time;
          this.greeting = false;
        }
      }
      this.aimedAt = target;
      this.footShadow.position.set(playerState.x,0.025,playerState.z);
      this.footShadow.material.opacity = 0.56 - air*0.36;
      this.footShadow.scale.setScalar(1+air*0.24);
      var cheer = 0;
      if (this.pulse.visible) {
        var phase = Math.min(1,(this.time-this.hitTime)/0.56);
        this.pulse.scale.setScalar(0.48 + phase*2.1);
        this.pulse.material.opacity = 1-phase;
        this.pulse.visible = phase < 1 && !reduceMotion;
        cheer = reduceMotion ? 0 : Math.sin(phase*Math.PI);
      }
      // 起点向孩子打招呼。首次移动后，朝向跟随游戏状态。
      if (playerState.speed > 0.2 || playerState.dash > 0 || playerState.y > 0.05) this.greeting = false;
      var facing = this.greeting ? Math.PI - 0.26 : playerState.ry;
      if (target && target.id.indexOf('goal_') === 0) facing = Math.atan2(playerState.x-target.x, playerState.z-target.z);
      var turn = facing - this.player.rotation.y;
      this.player.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) *
        (reduceMotion || this.greeting ? 1 : 1-Math.exp(-dt*21));
      MT.skyMotion.pose(this, playerState, dt, cheer, this.time-this.kickedAt);
      if (this.wildAura && this.wildMode && !reduceMotion) this.wildAura.rotation.z = this.time * 3.5;
      // 奔跑尾迹粒子渲染（真正兑现营地购买的星光/彩虹/火焰/雷电尾迹！）
      if (playerState.speed > 1.5 && !reduceMotion) {
        this._trailAcc = (this._trailAcc || 0) + dt;
        if (this._trailAcc >= 0.085) {
          this._trailAcc = 0;
          var tColors = {
            star: [0xfef08a],
            rainbow: [0xef4444, 0xfacc15, 0x22c55e, 0x38bdf8, 0xa855f7],
            flame: [0xf97316, 0xef4444, 0xfacc15],
            bolt: [0x38bdf8, 0x818cf8, 0xfef08a]
          };
          var pal = tColors[this.trailId || 'star'] || tColors.star;
          var col = pal[Math.floor(this.time * 12) % pal.length];
          this.burstParticles(playerState.x, playerState.y + 0.3, playerState.z, col, 2);
        }
      }
    }

    // 修复宠物跟随：始终在主角身后偏侧方（正号），不再挡在身前
    var targetPetX = playerState.x + Math.sin(playerState.ry) * 1.35 + (this.greeting ? 1.7 : 1.05);
    var targetPetZ = playerState.z + (this.greeting ? 0.1 : Math.cos(playerState.ry) * 1.35 + 0.35);
    this.petPos.x += (targetPetX - this.petPos.x) * Math.min(1, dt * 6);
    this.petPos.z += (targetPetZ - this.petPos.z) * Math.min(1, dt * 6);
    if (this.pet) {
      var hop = Math.abs(Math.sin(this.time * 6.5)) * (playerState.speed > 0.2 ? 0.36 : 0.12);
      this.petShadow.position.set(this.petPos.x,0.024,this.petPos.z);
      this.petShadow.visible = Math.hypot(this.petPos.x,this.petPos.z)<9;
      this.pet.position.set(this.petPos.x, reduceMotion ? 0 : hop+cheer*0.35, this.petPos.z);
      this.pet.rotation.y = playerState.ry;
    }

    this.fairyPos.x += (playerState.x - (this.greeting ? 1.94 : 1.45) - this.fairyPos.x) * Math.min(1, dt * 4.5);
    this.fairyPos.z += (playerState.z - 0.65 - this.fairyPos.z) * Math.min(1, dt * 4.5);
    if (this.fairy) {
      this.fairy.position.set(this.fairyPos.x, 1.55 + (reduceMotion ? 0 : Math.sin(this.time * 4.2) * 0.24), this.fairyPos.z);
      var flap = reduceMotion ? 0 : Math.sin(this.time * 24) * 0.6;
      if (this.fairyWingL) this.fairyWingL.rotation.y = flap;
      if (this.fairyWingR) this.fairyWingR.rotation.y = -flap;
    }

    this.gateOpen += (this.gateTarget - this.gateOpen) * Math.min(1, dt * 4.5);
    if (this.gateTarget) {
      var sink = Math.max(0,(this.gateOpen-0.58)/0.38);
      this.modeGroup.position.y = -4*sink*sink;
      this.modeGroup.visible = sink < 1 && !reduceMotion;
    }
    for (var g = 0; g < this.totemGate.length; g++) this.totemGate[g].position.y = -2.85*Math.pow(this.gateOpen, 1+0.7*Math.abs(g-1.5));
    if (this.rainbowBridge) {
      var extent = Math.max(0,(this.gateOpen-0.34)/0.66);
      this.rainbowBridge.visible = extent > 0;
      this.rainbowBridge.scale.z = extent;
      this.rainbowBridge.position.z = -8 - 3.6*extent;
      this.rainbowBridge.position.y = -0.35 + this.gateOpen * 0.26;
    }

    if (!reduceMotion) {
      this.rotor.rotation.z = -this.time*0.58;
      if (this.balloon) {
        this.balloon.position.y = 1.1 + Math.sin(this.time * 0.9) * 0.35;
        this.balloon.rotation.y = this.time * 0.2;
      }
      if (this.dusts) {
        for (var di = 0; di < this.dusts.length; di++) {
          var dm = this.dusts[di];
          dm.position.y = dm.userData.baseY + Math.sin(this.time * 2.2 + dm.userData.phase) * 0.35;
          dm.rotation.y = this.time * 1.6 + di;
        }
      }
    }
    for (var gi = 0; gi < this.gems.length; gi++) {
      var gm = this.gems[gi];
      if (!gm.collected && gm.mesh) {
        // 空中宝石经过脸前时淡出，保留原有采集位置和跳跃判定。
        if (gm.air) {
          var dz = gm.z - playerState.z;
          var offset = Math.hypot(gm.x - playerState.x, dz - 0.6 + playerState.y);
          gm.mesh.material.opacity = Math.min(1, Math.max(0.16, (offset - 0.68) * 1.85));
        }
        gm.mesh.rotation.y = reduceMotion ? gi : this.time * 2.8 + gi;
        gm.mesh.position.y = gm.y + (reduceMotion ? 0 : Math.sin(this.time * 3.5 + gi) * 0.14);
      }
    }

    for (var pi = this.particles.length - 1; pi >= 0; pi--) {
      var pt = this.particles[pi];
      pt.life -= dt;
      pt.vy -= 12 * dt;
      pt.mesh.position.x += pt.vx * dt;
      pt.mesh.position.y += pt.vy * dt;
      pt.mesh.position.z += pt.vz * dt;
      pt.mesh.scale.setScalar(Math.max(0.01, pt.life));
      if (pt.life <= 0) {
        this.particleGroup.remove(pt.mesh);
        this.particles.splice(pi, 1);
      }
    }

    // 一次短促后坐，再阻尼回正。使用时间采样，避免随机抖动。
    var age = this.time-this.shakeAt;
    var impulse = reduceMotion ? 0 : this.shake*Math.exp(-age*17);
    var sy = impulse*Math.cos(age*42);
    var push = reduceMotion ? 0 : Math.max(0,1-(this.time-this.hitTime)/0.32);
    var crossing = reduceMotion ? 0 : playerState.crossing || 0;
    if (playerState.fade || this.fade) {
      this.fade = reduceMotion ? 0 : playerState.fade || Math.max(0,this.fade-dt*3.6);
      this.container.parentNode.style.setProperty('--sky-crossing',this.fade);
    }
    var portrait = this.width < this.height;
    var baseZ = portrait ? 19.2 : 20.65;
    var focusX = reduceMotion ? 0 : playerState.x;
    var focusZ = reduceMotion ? 0 : playerState.z;
    this.camera.position.x += (focusX * 0.37 - this.camera.position.x) * Math.min(1, dt * 5);
    this.camera.position.y = (portrait ? 14.8 : 15.4) + sy - crossing*1.7;
    this.camera.position.z += (baseZ + focusZ * 0.22 - crossing*4.2 - this.camera.position.z) * Math.min(1, dt * 5);
    var zoom = 1 + 0.042*push*push;
    if (this.camera.zoom !== zoom) {
      this.camera.zoom = zoom;
      this.camera.updateProjectionMatrix();
    }
    this.camera.lookAt(focusX * 0.23, 0.4, focusZ * 0.19 - crossing*6.4 - (portrait ? 1.2 : -0.4));

    this.pet.visible = this.fairy.visible = !this.duelView;
    if (this.duelView) {
      this.petShadow.visible = false;
      MT.skyDuelArt.frame(this,reduceMotion);
    }
    this.renderer.render(this.scene, this.camera);
    this._projectLabels();
  };

  // 屏幕空间投影 + 轻量 Y 轴防叠压避让，杜绝标签撞字
  SkyRenderer.prototype._projectLabels = function () {
    var T = window.THREE;
    var vec = this._tmpVec || (this._tmpVec = new T.Vector3());
    var placed = [];
    for (var i = 0; i < this.labels.length; i++) {
      var lb = this.labels[i];
      if (!lb.el || !lb.worldPos) continue;
      vec.set(lb.worldPos.x, (lb.worldPos.y || 0) + lb.yOffset, lb.worldPos.z);
      vec.project(this.camera);
      if (vec.z > 1) { lb.el.style.opacity = '0'; continue; }
      var x = (vec.x * 0.5 + 0.5) * this.width;
      var y = (-vec.y * 0.5 + 0.5) * this.height;
      // 镜头跟随角色时，把数字牌留在可点击的岛屿视口内。
      if (!lb.halfWidth) lb.halfWidth = lb.el.offsetWidth / 2 + 5;
      x = Math.max(lb.halfWidth, Math.min(this.width - lb.halfWidth, x));
      for (var p = 0; p < placed.length; p++) {
        if (Math.abs(x - placed[p].x) < lb.halfWidth + placed[p].halfWidth && Math.abs(y - placed[p].y) < 49) {
          y = placed[p].y - 50;
        }
      }
      placed.push({ x: x, y: y, halfWidth: lb.halfWidth });
      lb.el.style.opacity = '1';
      lb.el.style.transform = 'translate(-50%, -50%) translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0)';
    }
  };

  SkyRenderer.prototype._projectLabelsFallback = function () {
    for (var i = 0; i < this.labels.length; i++) {
      var lb = this.labels[i];
      if (!lb.el || !lb.worldPos) continue;
      var x = this.width * (0.5 + (lb.worldPos.x / 10) * 0.42);
      var y = this.height * (0.48 + (lb.worldPos.z / 9) * 0.36);
      lb.el.style.opacity = '1';
      lb.el.style.transform = 'translate(-50%, -50%) translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0)';
    }
  };

  SkyRenderer.prototype.dispose = function () {
    this.disposed = true;
    this.clearModeObjects();
    if (this.webgl) {
      while (this.particleGroup.children.length) this.particleGroup.remove(this.particleGroup.children[0]);
      this.particles = [];
      MT.skyMeshes.disposeObject3D(this.scene, this._sharedPool);
      this._sharedPool.forEach(function (res) { if (res && res.dispose) res.dispose(); });
      this._sharedPool.clear();
      this._particleMats = {};
      this.totemGate = [];
      this.grassMat = null;
      if (this.renderer) {
        try {
          this.renderer.dispose();
          if (this.renderer.forceContextLoss) this.renderer.forceContextLoss();
          if (this.renderer.domElement && this.renderer.domElement.parentNode) {
            this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
          }
        } catch (e) {}
      }
    }
    this.renderer = null;
    this.scene = null;
    this.dragon = null;
  };

  MT.skyRenderer = {
    THEMES: THEMES,
    create: function (container, labelLayer, initCosmetics) {
      return new SkyRenderer(container, labelLayer, initCosmetics);
    }
  };
})(window.MT = window.MT || {});
