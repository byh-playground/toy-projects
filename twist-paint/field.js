class Battlefield {
    static coreX = -145;
    static height(z) {
        return Terrain.height(z);
    }
    static center(z) {
        return Terrain.center(z);
    }
    static width(z) {
        return Terrain.width(z);
    }
    static strength(radius) {
        return Balance.strength[Math.round((radius - 14) / 1.5)];
    }
    static outlets(count) {
        return Array.from({ length: count }, (_, i) => {
            const d = i - (count - 1) / 2;
            return { x: this.coreX + d * 38, z: d * 39 };
        });
    }
    static radius(level) {
        return 14 + (level - 1) * 1.5;
    }
    static speed(level) {
        return Balance.speed[level - 1];
    }
    static maxLevels = Balance.prices.map((row) => row.length + 1);
}
