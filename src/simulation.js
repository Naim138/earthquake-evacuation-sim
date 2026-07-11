// 3-Floor Evacuation Simulation Physics Engine with Dijkstra Routing

// Waypoint Nodes (x, y, z)
export const NODES = {
  // FLOOR 2 (z=8.0)
  "f2_room1": [7.5, 5.0, 8.0], "f2_room2": [21.0, 5.0, 8.0], "f2_room3": [33.5, 5.0, 8.0],
  "f2_room4": [7.5, 20.0, 8.0], "f2_room5": [21.0, 20.0, 8.0], "f2_room6": [33.5, 20.0, 8.0],
  "f2_corr_stairs": [5.0, 12.5, 8.0], "f2_corr_left": [8.0, 12.5, 8.0],
  "f2_corr_mid": [20.0, 12.5, 8.0], "f2_corr_right": [32.0, 12.5, 8.0],

  // FLOOR 1 (z=4.0)
  "f1_room1": [7.5, 5.0, 4.0], "f1_room2": [21.0, 5.0, 4.0], "f1_room3": [33.5, 5.0, 4.0],
  "f1_room4": [7.5, 20.0, 4.0], "f1_room5": [21.0, 20.0, 4.0], "f1_room6": [33.5, 20.0, 4.0],
  "f1_stairs_bottom": [10.0, 12.5, 4.0], "f1_corr_mid": [20.0, 12.5, 4.0],
  "f1_corr_right": [27.0, 12.5, 4.0], "f1_stairs_top": [35.0, 12.5, 4.0],

  // FLOOR 0 (z=0.0)
  "f0_stairs_bottom": [30.0, 12.5, 0.0], "f0_lobby_mid": [20.0, 12.5, 0.0],
  "f0_lobby_left": [10.0, 12.5, 0.0], "f0_exit_bottom": [15.0, 1.0, 0.0],
  "f0_exit_right": [39.0, 12.5, 0.0]
};

// Graph links
export const CONNECTIONS = [
  ["f2_room1", "f2_corr_left"], ["f2_room4", "f2_corr_left"],
  ["f2_room2", "f2_corr_mid"], ["f2_room5", "f2_corr_mid"],
  ["f2_room3", "f2_corr_right"], ["f2_room6", "f2_corr_right"],
  ["f2_corr_stairs", "f2_corr_left"], ["f2_corr_left", "f2_corr_mid"], ["f2_corr_mid", "f2_corr_right"],
  ["f2_corr_stairs", "f1_stairs_bottom"], // Stairs link F2 -> F1
  ["f1_room1", "f1_stairs_bottom"], ["f1_room4", "f1_stairs_bottom"],
  ["f1_room2", "f1_corr_mid"], ["f1_room5", "f1_corr_mid"],
  ["f1_room3", "f1_corr_right"], ["f1_room6", "f1_corr_right"],
  ["f1_stairs_bottom", "f1_corr_mid"], ["f1_corr_mid", "f1_corr_right"], ["f1_corr_right", "f1_stairs_top"],
  ["f1_stairs_top", "f0_stairs_bottom"], // Stairs link F1 -> F0
  ["f0_stairs_bottom", "f0_lobby_mid"], ["f0_lobby_mid", "f0_lobby_left"],
  ["f0_stairs_bottom", "f0_exit_right"],
  ["f0_lobby_left", "f0_exit_bottom"], ["f0_lobby_mid", "f0_exit_bottom"], ["f0_lobby_mid", "f0_exit_right"]
];

export class Agent {
  constructor(x, y, floor, mindset) {
    this.x = x;
    this.y = y;
    this.floor = floor;
    this.z = floor * 4.0; // 4.0 meters floor height
    this.vx = 0.0;
    this.vy = 0.0;
    this.evacuated = false;
    this.evacTime = null;
    this.panic = 0.0;
    this.mindset = mindset; // 0: Calm, 1: Panicked, 2: Herd, 3: Crowd Avoider
    this.lastRouteTime = -999.0;
    
    // Pathfinding state
    this.prevNode = this.findNearestNode();
    this.targetNode = this.prevNode;
    this.privateParent = null;
  }

  findNearestNode() {
    let bestNode = null;
    let bestDist = 1e9;
    const currentZ = this.floor * 4.0;

    for (const [node, pos] of Object.entries(NODES)) {
      if (pos[2] === currentZ) {
        const d = Math.hypot(this.x - pos[0], this.y - pos[1]);
        if (d < bestDist) {
          bestDist = d;
          bestNode = node;
        }
      }
    }
    return bestNode;
  }
}

export class Simulation {
  constructor() {
    this.W = 40.0;
    this.H = 25.0;
    this.nFloors = 3;
    this.floorH = 4.0;
    this.wallH = 3.0;

    // Parameters
    this.dt = 0.05;
    this.nAgents = 80;
    this.agentR = 0.3;
    this.vMax = 1.4;
    this.tau = 0.5;

    // Forces parameters
    this.aAgent = 2.0;
    this.bAgent = 0.3;
    this.aWall = 3.0;
    this.bWall = 0.2;

    // Earthquake settings
    this.quakePeakA = 3.0;
    this.quakeDecay = 0.15;
    this.quakeFreq = 6.0;
    this.quakeStartTime = null;

    // Building definitions
    this.walls = [];
    this.obstacles = [];
    this.stairs = [];
    this.exits = [];
    this.agents = [];
    this.time = 0.0;
    this.maxShakeIntensity = 0.0;

    // Setup network graph
    this.graph = {};
    this.staticParent = null;
    this.exitNodes = ["f0_exit_bottom", "f0_exit_right"];

    this.buildGraph();
    this.buildStructure();
  }

  // Pre-calculate waypoints graph edges & static parents
  buildGraph() {
    this.graph = {};
    for (const node in NODES) {
      this.graph[node] = {};
    }

    CONNECTIONS.forEach(([u, v]) => {
      const posU = NODES[u];
      const posV = NODES[v];
      const dist = Math.hypot(Math.hypot(posU[0] - posV[0], posU[1] - posV[1]), posU[2] - posV[2]);
      this.graph[u][v] = dist;
      this.graph[v][u] = dist;
    });

    // Compute Calm path parent pointers static lookups
    const { parent } = this.dijkstra(this.exitNodes);
    this.staticParent = parent;
  }

  // Dijkstra shortest path calculator
  dijkstra(targets, dynamicWeights = null) {
    const dist = {};
    const parent = {};
    const visited = new Set();
    const pq = []; // simple queue array of [dist, node]

    for (const node in NODES) {
      dist[node] = Infinity;
      parent[node] = null;
    }

    targets.forEach(t => {
      dist[t] = 0.0;
      pq.push([0.0, t]);
    });

    while (pq.length > 0) {
      // sort to mimic min-priority-heap
      pq.sort((a, b) => a[0] - b[0]);
      const [d, u] = pq.shift();

      if (visited.has(u)) continue;
      visited.add(u);

      if (d > dist[u]) continue;

      for (const v in this.graph[u]) {
        let w = this.graph[u][v];
        if (dynamicWeights) {
          const key1 = `${u},${v}`;
          const key2 = `${v},${u}`;
          if (dynamicWeights[key1] !== undefined) {
            w = dynamicWeights[key1];
          } else if (dynamicWeights[key2] !== undefined) {
            w = dynamicWeights[key2];
          }
        }

        if (dist[u] + w < dist[v]) {
          dist[v] = dist[u] + w;
          parent[v] = u;
          pq.push([dist[v], v]);
        }
      }
    }

    return { dist, parent };
  }

  // Define multi-floor structural components (exactly like Colab)
  buildStructure() {
    this.walls = [];
    this.obstacles = [];
    
    // Exits (Ground floor y=0 and x=W boundaries)
    this.exits = [
      { pos: [15.0, 0.0], w: 4.0 }, // Bottom Ground Exit
      { pos: [this.W, 12.5], w: 3.0 } // Right Ground Exit
    ];

    const exitBottom = [13.0, 17.0];
    const exitRight = [11.0, 14.0];

    // Perimeter walls for all floors
    for (let f = 0; f < this.nFloors; f++) {
      if (f === 0) {
        this.walls.push([0.0, 0.0, exitBottom[0], 0.0, 0]);
        this.walls.push([exitBottom[1], 0.0, this.W, 0.0, 0]);
        this.walls.push([this.W, 0.0, this.W, exitRight[0], 0]);
        this.walls.push([this.W, exitRight[1], this.W, this.H, 0]);
      } else {
        this.walls.push([0.0, 0.0, this.W, 0.0, f]); // solid bottom wall
        this.walls.push([this.W, 0.0, this.W, this.H, f]); // solid right wall
      }
      this.walls.push([0.0, this.H, this.W, this.H, f]); // Top wall
      this.walls.push([0.0, 0.0, 0.0, this.H, f]); // Left wall
    }

    // Floor 1 & 2 Inner Rooms (Office partitions)
    for (const f of [1, 2]) {
      // Corridors at y=10 and y=15
      // Gaps (doors) at x=[7,9], [19,21], [31,33]
      this.walls.push([0.0, 10.0, 7.0, 10.0, f]);
      this.walls.push([9.0, 10.0, 19.0, 10.0, f]);
      this.walls.push([21.0, 10.0, 31.0, 10.0, f]);
      this.walls.push([33.0, 10.0, this.W, 10.0, f]);

      this.walls.push([0.0, 15.0, 7.0, 15.0, f]);
      this.walls.push([9.0, 15.0, 19.0, 15.0, f]);
      this.walls.push([21.0, 15.0, 31.0, 15.0, f]);
      this.walls.push([33.0, 15.0, this.W, 15.0, f]);

      // Vertical room separators at x=15 and x=27
      this.walls.push([15.0, 0.0, 15.0, 10.0, f]);
      this.walls.push([27.0, 0.0, 27.0, 10.0, f]);
      this.walls.push([15.0, 15.0, 15.0, this.H, f]);
      this.walls.push([27.0, 15.0, 27.0, this.H, f]);
    }

    // Floor 0 reception partitions at x=25 (door at y=[8, 12])
    this.walls.push([25.0, 0.0, 25.0, 8.0, 0]);
    this.walls.push([25.0, 12.0, 25.0, this.H, 0]);

    // Ground floor obstacles columns (cx, cy, radius, floor)
    this.obstacles = [
      [10.0, 7.0, 1.0, 0],
      [20.0, 18.0, 1.0, 0],
      [30.0, 7.0, 1.0, 0],
      [15.0, 18.0, 1.0, 0]
    ];

    // Staircase transitions
    this.stairs = [
      {
        id: "stairs_2_1",
        top_floor: 2,
        bottom_floor: 1,
        top_pos: [5.0, 12.5, 8.0],
        bottom_pos: [10.0, 12.5, 4.0],
        width: 3.0
      },
      {
        id: "stairs_1_0",
        top_floor: 1,
        bottom_floor: 0,
        top_pos: [35.0, 12.5, 4.0],
        bottom_pos: [30.0, 12.5, 0.0],
        width: 3.0
      }
    ];
  }

  // Reset agent positions and routing
  reset() {
    this.time = 0.0;
    this.quakeStartTime = null;
    this.maxShakeIntensity = 0.0;
    this.spawnAgents();
  }

  spawnAgents() {
    this.agents = [];
    let tries = 0;
    const maxTries = this.nAgents * 150;

    // Spawn weights: 35% F2, 35% F1, 30% F0
    const spawnFloorChoices = [];
    for (let i = 0; i < 35; i++) spawnFloorChoices.push(2);
    for (let i = 0; i < 35; i++) spawnFloorChoices.push(1);
    for (let i = 0; i < 30; i++) spawnFloorChoices.push(0);

    // Mindset weights: 40% Calm (0), 20% Panicked (1), 20% Herd (2), 20% Avoider (3)
    const mindsetChoices = [];
    for (let i = 0; i < 40; i++) mindsetChoices.push(0);
    for (let i = 0; i < 20; i++) mindsetChoices.push(1);
    for (let i = 0; i < 20; i++) mindsetChoices.push(2);
    for (let i = 0; i < 20; i++) mindsetChoices.push(3);

    while (this.agents.length < this.nAgents && tries < maxTries) {
      tries++;
      const floor = spawnFloorChoices[Math.floor(Math.random() * spawnFloorChoices.length)];
      let x, y;

      if (floor > 0) {
        // Upper floor: Spawn inside office rooms
        const ySide = Math.random() < 0.5 ? "bottom" : "top";
        y = ySide === "bottom" ? this.randomUniform(1.5, 8.5) : this.randomUniform(16.5, this.H - 1.5);
        x = this.randomUniform(1.5, this.W - 1.5);
      } else {
        // Ground floor: lobby
        x = this.randomUniform(2.0, this.W - 2.0);
        y = this.randomUniform(2.0, this.H - 2.0);
        // Avoid walls
        if (Math.abs(x - 25.0) < 1.0 && (y < 8.0 || y > 12.0)) continue;
      }

      // Avoid columns (only on Floor 0)
      if (floor === 0) {
        let hitsCol = false;
        for (const [cx, cy, r] of this.obstacles) {
          if (Math.hypot(x - cx, y - cy) < r + this.agentR + 0.3) {
            hitsCol = true;
            break;
          }
        }
        if (hitsCol) continue;
      }

      // Avoid agent overlaps
      let overlapsAgent = false;
      for (const a of this.agents) {
        if (a.floor === floor && Math.hypot(x - a.x, y - a.y) < this.agentR * 2.2) {
          overlapsAgent = true;
          break;
        }
      }
      if (overlapsAgent) continue;

      const mindset = mindsetChoices[Math.floor(Math.random() * mindsetChoices.length)];
      this.agents.push(new Agent(x, y, floor, mindset));
    }
  }

  triggerEarthquake() {
    this.quakeStartTime = this.time;
  }

  quakeMagnitude(t) {
    if (this.quakeStartTime === null || t < this.quakeStartTime) {
      return 0.0;
    }
    const elapsed = t - this.quakeStartTime;
    const intensity = this.quakePeakA * Math.exp(-this.quakeDecay * elapsed) * Math.abs(Math.sin(this.quakeFreq * elapsed));
    if (intensity > this.maxShakeIntensity) {
      this.maxShakeIntensity = intensity;
    }
    return intensity;
  }

  pointSegmentDist(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const length2 = dx * dx + dy * dy;

    let cx, cy;
    if (length2 === 0) {
      cx = x1;
      cy = y1;
    } else {
      let t = ((px - x1) * dx + (py - y1) * dy) / length2;
      t = Math.max(0, Math.min(1, t));
      cx = x1 + t * dx;
      cy = y1 + t * dy;
    }

    const ddx = px - cx;
    const ddy = py - cy;
    const dist = Math.hypot(ddx, ddy);

    return [dist, ddx, ddy];
  }

  step() {
    const q = this.quakeMagnitude(this.time);
    const forces = Array(this.agents.length).fill(null).map(() => ({ fx: 0.0, fy: 0.0 }));

    // 1. Calculate Congestion for Crowd Avoider Routing
    const congestion = {};
    for (const node in NODES) {
      congestion[node] = 0;
    }

    this.agents.forEach(a => {
      if (a.evacuated) return;
      const currentZ = a.floor * 4.0;
      for (const [node, pos] of Object.entries(NODES)) {
        if (pos[2] === currentZ) {
          if (Math.hypot(a.x - pos[0], a.y - pos[1]) < 3.5) {
            congestion[node]++;
          }
        }
      }
    });

    // 2. Update agent waypoint targets & mindsets path routes
    this.agents.forEach(a => {
      if (a.evacuated) return;

      // Crowd Avoider: recalculate dynamic shortest path periodically
      if (a.mindset === 3 && (this.time - a.lastRouteTime > 1.2 || !a.privateParent)) {
        a.lastRouteTime = this.time;
        
        const dynamicWeights = {};
        for (const u in this.graph) {
          for (const v in this.graph[u]) {
            const congFactor = 1.0 + 3.5 * (congestion[u] + congestion[v]);
            const key = `${u},${v}`;
            dynamicWeights[key] = this.graph[u][v] * congFactor;
          }
        }
        
        const { parent } = this.dijkstra(this.exitNodes, dynamicWeights);
        a.privateParent = parent;
      }

      // Check current node distance
      const [tx, ty, tz] = NODES[a.targetNode];
      const d = Math.hypot(tx - a.x, ty - a.y);

      // Reached waypoint: advance to next
      if (d < 0.8) {
        a.prevNode = a.targetNode;
        const pDict = (a.mindset === 3 && a.privateParent) ? a.privateParent : this.staticParent;
        const nxt = pDict[a.targetNode];

        if (nxt === null) {
          // Reached exit!
          a.evacuated = true;
          a.evacTime = this.time;
          a.x = tx;
          a.y = ty;
          a.z = -10.0; // hide mesh below ground
          a.vx = 0.0;
          a.vy = 0.0;
        } else {
          a.targetNode = nxt;
          a.floor = Math.floor(NODES[nxt][2] / this.floorH);
        }
      }
    });

    // 3. Compute social forces
    for (let i = 0; i < this.agents.length; i++) {
      const a = this.agents[i];
      if (a.evacuated) continue;

      let fx = 0.0;
      let fy = 0.0;

      const [tx, ty, tz] = NODES[a.targetNode];
      const ddx = tx - a.x;
      const ddy = ty - a.y;
      const dist = Math.hypot(ddx, ddy) + 1e-6;

      // Shake panic build-up
      a.panic = Math.min(1.0, a.panic * 0.92 + q * 0.14);

      // Mindset speed modifier
      let speed = this.vMax;
      if (a.mindset === 1) { // Panicked
        speed = this.vMax * 1.4 * (1.0 - 0.45 * a.panic);
      } else {
        speed = this.vMax * (1.0 - 0.3 * a.panic);
      }

      const dvx = (ddx / dist) * speed;
      const dvy = (ddy / dist) * speed;

      // Driving force towards next node
      fx += (dvx - a.vx) / this.tau;
      fy += (dvy - a.vy) / this.tau;

      // Herd force (Mindset 2 alignment, or panicked agents running)
      if (a.mindset === 2 || (a.mindset === 1 && a.panic > 0.5)) {
        let neighborVx = 0.0;
        let neighborVy = 0.0;
        let k = 0;
        
        for (let j = 0; j < this.agents.length; j++) {
          const b = this.agents[j];
          if (b === a || b.evacuated || b.floor !== a.floor) continue;
          
          const dNb = Math.hypot(a.x - b.x, a.y - b.y);
          if (dNb < 4.5) {
            neighborVx += b.vx;
            neighborVy += b.vy;
            k++;
          }
        }
        if (k > 0) {
          const hVx = neighborVx / k;
          const hVy = neighborVy / k;
          fx += 2.0 * (hVx - a.vx);
          fy += 2.0 * (hVy - a.vy);
        }
      }

      // Agent-agent repulsion (restricted to same floor)
      for (let j = 0; j < this.agents.length; j++) {
        if (i === j) continue;
        const b = this.agents[j];
        if (b.evacuated || b.floor !== a.floor) continue;

        const rx = a.x - b.x;
        const ry = a.y - b.y;
        const dAb = Math.hypot(rx, ry) + 1e-6;

        if (dAb < 2.5) {
          const strength = this.aAgent * (1.0 + 1.5 * a.panic);
          const f = strength * Math.exp((2 * this.agentR - dAb) / this.bAgent);
          fx += (f * rx) / dAb;
          fy += (f * ry) / dAb;
        }
      }

      // Wall repulsion (same floor only)
      this.walls.forEach(([x1, y1, x2, y2, fIdx]) => {
        if (fIdx !== a.floor) return;

        const [dAw, ddx2, ddy2] = this.pointSegmentDist(a.x, a.y, x1, y1, x2, y2);
        if (dAw < 1.8) {
          const f = this.aWall * Math.exp((this.agentR - dAw) / this.bWall);
          const dd = dAw + 1e-6;
          fx += (f * ddx2) / dd;
          fy += (f * ddy2) / dd;
        }
      });

      // Column obstacles repulsion (Floor 0 only)
      if (a.floor === 0) {
        this.obstacles.forEach(([cx, cy, r]) => {
          const rx = a.x - cx;
          const ry = a.y - cy;
          const dAo = Math.hypot(rx, ry) + 1e-6;

          if (dAo < r + 1.8) {
            const f = this.aWall * Math.exp((r + this.agentR - dAo) / this.bWall);
            fx += (f * rx) / dAo;
            fy += (f * ry) / dAo;
          }
        });
      }

      // Earthquake stumbling pushes
      if (q > 0.05) {
        const ang = Math.random() * 2 * Math.PI;
        const push = q * (a.mindset === 1 ? 2.2 : 1.4);
        fx += Math.cos(ang) * push;
        fy += Math.sin(ang) * push;
      }

      forces[i] = { fx, fy };
    }

    // 4. Integrate speeds & update heights
    for (let i = 0; i < this.agents.length; i++) {
      const a = this.agents[i];
      if (a.evacuated) continue;

      const f = forces[i];
      a.vx += f.fx * this.dt;
      a.vy += f.fy * this.dt;

      // Speed limits
      const sp = Math.hypot(a.vx, a.vy);
      const maxsp = this.vMax * (a.mindset === 1 ? 1.6 : 1.3);
      if (sp > maxsp) {
        a.vx = (a.vx / sp) * maxsp;
        a.vy = (a.vy / sp) * maxsp;
      }

      a.x += a.vx * this.dt;
      a.y += a.vy * this.dt;

      // Clamp inside border boundaries
      a.x = Math.min(Math.max(a.x, 0.05), this.W - 0.05);
      a.y = Math.min(Math.max(a.y, 0.05), this.H - 0.05);

      // Height (Z coordinate) staircase interpolation
      const [x1, y1, z1] = NODES[a.prevNode];
      const [x2, y2, z2] = NODES[a.targetNode];

      if (z1 !== z2) {
        // Agent is climbing stairs
        const dx_s = x2 - x1;
        const dy_s = y2 - y1;
        const segLen2 = dx_s * dx_s + dy_s * dy_s + 1e-6;
        
        // Find projection of agent onto stairs path segment
        let proj = ((a.x - x1) * dx_s + (a.y - y1) * dy_s) / segLen2;
        proj = Math.max(0.0, Math.min(1.0, proj));
        a.z = z1 + proj * (z2 - z1);
      } else {
        a.z = z1;
      }
    }

    this.time += this.dt;
    return q;
  }

  randomUniform(min, max) {
    return Math.random() * (max - min) + min;
  }
}
