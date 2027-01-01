class Battlefield {
    static coreX = -145;
    static height(z) {
        const u = Math.max(0, Math.min(1, (-z - 300) / 1250));
        return 180 * u * u * (3 - 2 * u);
    }
    static center(z) {
        return -z * 0.22;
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
        return 1 + 0.22 * (level - 1);
    }
    static maxLevels = [7, 3, 5];
}
