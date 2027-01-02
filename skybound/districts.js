import * as T from 'three';
import { regionAt, span } from './regions.js';
import { createHouses } from './houses.js';
import { createStream } from './river.js';

// A near town and a distant silhouette share the same lots, scale and roof
// colours. Retain a small hysteresis band on both thresholds while swinging.
class DistrictView {
  group = new T.Group();
  near = null;
  constructor(scene, region) {
    this.region = region;
    const { town, river } = region;
    if (river) this.flow = createStream(this.group, river);
    if (town) {
      this.center = new T.Box3().setFromPoints(town.buildings).getCenter(new T.Vector3());
      this.far = new T.Group();
      createHouses(this.far, town.buildings, true);
      this.group.add(this.far);
    }
    scene.add(this.group);
  }
  update(p, dt) {
    this.flow?.(dt);
    if (!this.far) return;
    const distance = this.center.distanceTo(p);
    if (distance < 520 && !this.near) {
      this.near = new T.Group();
      this.animate = createHouses(this.near, this.region.town.buildings);
      this.near.traverse((obj) => {
        if (obj.isMesh) obj.layers.enable(3);
      });
      this.group.add(this.near);
    } else if (distance > 680 && this.near) {
      DistrictView.remove(this.near);
      this.near = null;
      this.animate = null;
    }
    this.far.visible = !this.near && distance < 1740;
    this.animate?.(dt);
  }
  static remove(group) {
    group.removeFromParent();
    group.traverse((o) => {
      o.geometry?.dispose();
      if (o.material && !o.material.userData.shared) {
        o.material.map?.dispose();
        o.material.dispose();
      }
    });
  }
}

export class Districts {
  views = new Map();
  constructor(scene) {
    this.scene = scene;
  }
  update(p, dt) {
    const i = Math.round(p.x / span),
      j = Math.round(p.z / span);
    // No view lookup depends on the path or on a previous frame being close.
    if (!this.last || Math.hypot(p.x - this.last.x, p.z - this.last.z) > 64) {
      this.last = p.clone();
      const gap = (x, z) =>
        Math.hypot(Math.max(0, Math.abs(x - p.x) - span / 2), Math.max(0, Math.abs(z - p.z) - span / 2));
      for (const [key, view] of this.views) {
        if (gap(view.region.x, view.region.z) > 1900) {
          DistrictView.remove(view.group);
          this.views.delete(key);
        }
      }
      for (let x = i - 2; x <= i + 2; x++)
        for (let z = j - 2; z <= j + 2; z++) {
          const key = x + ',' + z;
          if (this.views.has(key) || gap(x * span, z * span) > 1660) continue;
          const region = regionAt(x * span, z * span);
          if (region.town || region.river) this.views.set(key, new DistrictView(this.scene, region));
        }
    }
    for (const view of this.views.values()) view.update(p, dt);
  }
}
