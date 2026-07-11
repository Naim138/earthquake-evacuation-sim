import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export class Renderer3D {
  constructor(container) {
    this.container = container;
    this.scene = null;
    this.camera = null;
    this.renderer = null;
    this.controls = null;
    
    // Group references
    this.worldGroup = null;
    this.agentMeshes = [];
    this.lights = [];
    this.obstaclesMeshes = [];
    this.wallsMeshes = [];
    this.exitsMeshes = [];
    this.stairsMeshes = [];

    // Mindset color codes
    this.mindsetColors = {
      0: 0x2563eb, // Calm Strategic (Bright Blue)
      1: 0xdc2626, // Panicked (Bright Red)
      2: 0x4f46e5, // Herd Follower (Indigo)
      3: 0xea580c  // Crowd Avoider (Orange)
    };
  }

  // Initialize WebGL Scene
  init(sim) {
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;

    // 1. Scene background (Light gray slate)
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xf1f5f9);
    this.scene.fog = new THREE.Fog(0xf1f5f9, 50, 130);

    // 2. Camera View
    this.camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 1000);
    this.camera.position.set(sim.W * 0.65, 30, sim.H * 1.35);

    // 3. Renderer WebGL Setup
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.container.innerHTML = '';
    this.container.appendChild(this.renderer.domElement);

    // 4. Orbit Controls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(sim.W / 2, 4, sim.H / 2);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.48; // prevent going under Floor 0
    this.controls.update();

    // 5. Lighting Setup
    this.setupLighting(sim);

    // 6. World Group containing building elements
    this.worldGroup = new THREE.Group();
    this.scene.add(this.worldGroup);

    this.buildRoom(sim);
  }

  setupLighting(sim) {
    // Ambient Light (bright slate-sky tint)
    const ambientLight = new THREE.AmbientLight(0xe2e8f0, 0.85);
    this.scene.add(ambientLight);
    this.lights.push(ambientLight);

    // Directional Sun Light (casts shadows)
    const sunLight = new THREE.DirectionalLight(0xffffff, 1.4);
    sunLight.position.set(sim.W * 0.5, 50, sim.H * 0.4);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.camera.left = -sim.W * 0.7;
    sunLight.shadow.camera.right = sim.W * 0.7;
    sunLight.shadow.camera.top = sim.H * 1.2;
    sunLight.shadow.camera.bottom = -sim.H * 1.2;
    sunLight.shadow.camera.near = 0.5;
    sunLight.shadow.camera.far = 150;
    sunLight.shadow.bias = -0.0005;
    this.scene.add(sunLight);
    this.lights.push(sunLight);
  }

  // Render Humanoid mesh: torso, sphere head, legs and arm cylinders
  createHumanoidMesh(colorHex) {
    const group = new THREE.Group();
    
    // Torso
    const torsoGeo = new THREE.CylinderGeometry(0.12, 0.08, 0.45, 8);
    const torsoMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.5 });
    const torso = new THREE.Mesh(torsoGeo, torsoMat);
    torso.position.y = 0.35;
    torso.castShadow = true;
    torso.receiveShadow = true;
    group.add(torso);
    
    // Head (Sphere skin-colored)
    const headGeo = new THREE.SphereGeometry(0.08, 12, 12);
    const headMat = new THREE.MeshStandardMaterial({ color: 0xffdbac, roughness: 0.6 });
    const head = new THREE.Mesh(headGeo, headMat);
    head.position.y = 0.65;
    head.castShadow = true;
    group.add(head);
    
    // Left Leg
    const legGeo = new THREE.CylinderGeometry(0.03, 0.02, 0.3, 6);
    const legMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 });
    const leftLeg = new THREE.Mesh(legGeo, legMat);
    leftLeg.position.set(-0.06, 0.15, 0);
    leftLeg.castShadow = true;
    group.add(leftLeg);
    
    // Right Leg
    const rightLeg = leftLeg.clone();
    rightLeg.position.x = 0.06;
    group.add(rightLeg);
    
    // Left Arm
    const armGeo = new THREE.CylinderGeometry(0.025, 0.02, 0.26, 6);
    const armMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.5 });
    const leftArm = new THREE.Mesh(armGeo, armMat);
    leftArm.position.set(-0.15, 0.42, 0);
    leftArm.rotation.z = Math.PI / 12;
    leftArm.castShadow = true;
    group.add(leftArm);
    
    // Right Arm
    const rightArm = leftArm.clone();
    rightArm.position.x = 0.15;
    rightArm.rotation.z = -Math.PI / 12;
    group.add(rightArm);
    
    // Save inner components inside userData for animations
    group.userData = {
      torso: torso,
      leftLeg: leftLeg,
      rightLeg: rightLeg,
      leftArm: leftArm,
      rightArm: rightArm
    };

    return group;
  }

  // Draw floors, walls, columns, stairs, and spawn agents in 3D
  buildRoom(sim) {
    // Clear old elements
    while (this.worldGroup.children.length > 0) {
      this.worldGroup.remove(this.worldGroup.children[0]);
    }
    
    this.obstaclesMeshes = [];
    this.wallsMeshes = [];
    this.exitsMeshes = [];
    this.stairsMeshes = [];
    this.agentMeshes = [];

    // 1. Build Multi-Floor Slabs (Floor 0: solid, Upper Floors: glass transparency)
    for (let f = 0; f < sim.nFloors; f++) {
      const floorGeo = new THREE.BoxGeometry(sim.W, 0.12, sim.H);
      const floorMat = new THREE.MeshStandardMaterial({
        color: f === 0 ? 0xe2e8f0 : 0xbfdbfe,
        roughness: 0.6,
        metalness: 0.1,
        transparent: f > 0,
        opacity: f > 0 ? 0.35 : 1.0
      });
      const floorMesh = new THREE.Mesh(floorGeo, floorMat);
      floorMesh.position.set(sim.W / 2, f * sim.floorH, sim.H / 2);
      floorMesh.receiveShadow = true;
      this.worldGroup.add(floorMesh);

      // Add Grid overlay on floor
      const grid = new THREE.GridHelper(Math.max(sim.W, sim.H) * 1.2, 30, f === 0 ? 0x94a3b8 : 0x60a5fa, 0xe2e8f0);
      grid.position.set(sim.W / 2, f * sim.floorH + 0.061, sim.H / 2);
      grid.material.transparent = true;
      grid.material.opacity = f > 0 ? 0.3 : 0.6;
      this.worldGroup.add(grid);
    }

    // 2. Add structural support pillars (Cylinders connecting the floors)
    const pillarGeo = new THREE.CylinderGeometry(0.18, 0.18, sim.floorH, 12);
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.7 });
    
    for (let f = 0; f < sim.nFloors; f++) {
      const pillarPositions = [
        [2, 2], [sim.W - 2, 2], [2, sim.H - 2], [sim.W - 2, sim.H - 2],
        [15, 2], [25, 2], [15, sim.H - 2], [25, sim.H - 2]
      ];
      pillarPositions.forEach(([px, py]) => {
        const pMesh = new THREE.Mesh(pillarGeo, pillarMat);
        pMesh.position.set(px, f * sim.floorH + sim.floorH / 2, py);
        pMesh.castShadow = true;
        pMesh.receiveShadow = true;
        this.worldGroup.add(pMesh);
      });
    }

    // 3. Render Walls (solid on floor 0, transparent glass on upper floors)
    sim.walls.forEach(([x1, y1, x2, y2, fIdx]) => {
      const len = Math.hypot(x2 - x1, y2 - y1);
      const wallGeo = new THREE.BoxGeometry(len, sim.wallH, 0.15);
      const wallMat = new THREE.MeshStandardMaterial({
        color: 0x334155, // slate-700
        roughness: 0.7,
        transparent: fIdx > 0,
        opacity: fIdx > 0 ? 0.35 : 0.9
      });
      const wallMesh = new THREE.Mesh(wallGeo, wallMat);
      wallMesh.position.set((x1 + x2) / 2, fIdx * sim.floorH + sim.wallH / 2, (y1 + y2) / 2);
      wallMesh.rotation.y = -Math.atan2(y2 - y1, x2 - x1);
      wallMesh.castShadow = true;
      wallMesh.receiveShadow = true;
      this.worldGroup.add(wallMesh);
      this.wallsMeshes.push(wallMesh);
    });

    // 4. Render Columns obstacles (lobby floor 0 columns)
    sim.obstacles.forEach(([cx, cy, r, fIdx]) => {
      const geo = new THREE.CylinderGeometry(r, r, sim.wallH, 16);
      const mat = new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        roughness: 0.6,
        transparent: fIdx > 0,
        opacity: fIdx > 0 ? 0.4 : 0.95
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(cx, fIdx * sim.floorH + sim.wallH / 2, cy);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.worldGroup.add(mesh);
      this.obstaclesMeshes.push(mesh);
    });

    // 5. Render Glowing Exit pads
    sim.exits.forEach(ex => {
      const exitGeo = new THREE.CylinderGeometry(ex.w / 2, ex.w / 2, 0.05, 24);
      const exitMat = new THREE.MeshStandardMaterial({
        color: 0x10b981,
        emissive: 0x10b981,
        emissiveIntensity: 0.8,
        transparent: true,
        opacity: 0.75
      });
      const exitMesh = new THREE.Mesh(exitGeo, exitMat);
      exitMesh.position.set(ex.pos[0], 0.03, ex.pos[1]);
      this.worldGroup.add(exitMesh);
      this.exitsMeshes.push(exitMesh);

      // Soft green ceiling light at exit points
      const exitLight = new THREE.PointLight(0x10b981, 1.0, 7.0);
      exitLight.position.set(ex.pos[0], 2.5, ex.pos[1]);
      this.scene.add(exitLight);
      this.lights.push(exitLight);
    });

    // 6. Render Stepped Staircases (Stepped stairs between floor layers)
    sim.stairs.forEach(st => {
      const [x1, y1, z1] = st.top_pos;
      const [x2, y2, z2] = st.bottom_pos;
      const dx = x2 - x1;
      const dy = y2 - y1;
      const dz = z2 - z1; // negative height difference
      const horizLen = Math.hypot(dx, dy);
      const w = st.width || 3.0;

      const stairMat = new THREE.MeshStandardMaterial({
        color: 0x2563eb, // blue stairs
        roughness: 0.5,
        metalness: 0.1,
        emissive: 0x1d4ed8,
        emissiveIntensity: 0.15
      });

      const group = new THREE.Group();
      group.position.set(x1, z1, y1);

      const numSteps = 22;
      const stepHeight = Math.abs(dz) / numSteps;
      const stepDepth = horizLen / numSteps;

      for (let i = 0; i < numSteps; i++) {
        // Step box
        const stepGeo = new THREE.BoxGeometry(stepDepth * 1.05, stepHeight, w);
        const stepMesh = new THREE.Mesh(stepGeo, stairMat);
        
        const t = i / numSteps;
        const sx = t * horizLen + stepDepth / 2;
        const sy = dz + (i * stepHeight) + stepHeight / 2;
        stepMesh.position.set(sx, sy, 0);

        stepMesh.castShadow = true;
        stepMesh.receiveShadow = true;
        group.add(stepMesh);
      }

      // Rotate group around Y axis to face the connection direction
      group.rotation.y = -Math.atan2(dy, dx);
      this.worldGroup.add(group);
      this.stairsMeshes.push(group);
    });

    // 7. Instantiate Humanoid Agent Models
    sim.agents.forEach(agent => {
      const colorHex = this.mindsetColors[agent.mindset];
      const mesh = this.createHumanoidMesh(colorHex);
      this.worldGroup.add(mesh);
      this.agentMeshes.push(mesh);
    });
  }

  // Update loop for agent positions and limb swings
  update(sim, quakeIntensity) {
    if (this.agentMeshes.length !== sim.agents.length) {
      this.buildRoom(sim);
    }

    const time = performance.now() * 0.007;

    for (let i = 0; i < sim.agents.length; i++) {
      const agent = sim.agents[i];
      const mesh = this.agentMeshes[i];

      if (!mesh) continue;

      if (agent.evacuated) {
        mesh.visible = false;
      } else {
        mesh.visible = true;
        // Position humanoid at coordinates (3D Y coordinate represents physics Z height)
        mesh.position.set(agent.x, agent.z, agent.y);

        const velMag = Math.hypot(agent.vx, agent.vy);

        // Face walking direction
        if (velMag > 0.05) {
          mesh.rotation.y = -Math.atan2(agent.vy, agent.vx) + Math.PI / 2;
        }

        // Swing limbs (legs and arms) while walking
        const swingSpeed = velMag * 4.0;
        if (swingSpeed > 0.2 && !sim.quakeStartTime) {
          const swing = Math.sin(time * swingSpeed) * 0.45;
          if (mesh.userData.leftLeg) mesh.userData.leftLeg.rotation.x = swing;
          if (mesh.userData.rightLeg) mesh.userData.rightLeg.rotation.x = -swing;
          if (mesh.userData.leftArm) mesh.userData.leftArm.rotation.x = -swing * 0.5;
          if (mesh.userData.rightArm) mesh.userData.rightArm.rotation.x = swing * 0.5;
        } else if (quakeIntensity > 0.1) {
          // If shaking, stumbling arm animation
          const stumbleSwing = Math.sin(time * 12.0) * 0.6;
          if (mesh.userData.leftArm) mesh.userData.leftArm.rotation.z = Math.PI/4 + stumbleSwing;
          if (mesh.userData.rightArm) mesh.userData.rightArm.rotation.z = -Math.PI/4 - stumbleSwing;
          if (mesh.userData.leftLeg) mesh.userData.leftLeg.rotation.x = stumbleSwing * 0.2;
          if (mesh.userData.rightLeg) mesh.userData.rightLeg.rotation.x = -stumbleSwing * 0.2;
        } else {
          // Idle poses
          if (mesh.userData.leftLeg) mesh.userData.leftLeg.rotation.x = 0;
          if (mesh.userData.rightLeg) mesh.userData.rightLeg.rotation.x = 0;
          if (mesh.userData.leftArm) {
            mesh.userData.leftArm.rotation.x = 0;
            mesh.userData.leftArm.rotation.z = Math.PI / 12;
          }
          if (mesh.userData.rightArm) {
            mesh.userData.rightArm.rotation.x = 0;
            mesh.userData.rightArm.rotation.z = -Math.PI / 12;
          }
        }

        // Update colors based on mindset state
        let colorHex = this.mindsetColors[agent.mindset];
        if (agent.panic > 0.65) {
          colorHex = 0xdc2626; // turns bright panicked red
        }

        if (mesh.userData.torso) mesh.userData.torso.material.color.setHex(colorHex);
        if (mesh.userData.leftArm) mesh.userData.leftArm.material.color.setHex(colorHex);
        if (mesh.userData.rightArm) mesh.userData.rightArm.material.color.setHex(colorHex);
      }
    }

    // Camera/world vibrations during seismic events
    if (quakeIntensity > 0.01) {
      const shakeFactor = quakeIntensity * 0.05;
      this.worldGroup.position.x = (Math.random() - 0.5) * shakeFactor;
      this.worldGroup.position.z = (Math.random() - 0.5) * shakeFactor;

      // Small angle rotation wobble
      this.worldGroup.rotation.z = (Math.random() - 0.5) * quakeIntensity * 0.002;
    } else {
      this.worldGroup.position.set(0, 0, 0);
      this.worldGroup.rotation.set(0, 0, 0);
    }

    // Refresh rendering viewport
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  resize() {
    if (!this.renderer || !this.camera || !this.container) return;
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    
    this.renderer.setSize(width, height);
  }

  destroy() {
    if (this.renderer) {
      this.renderer.dispose();
    }
  }
}
