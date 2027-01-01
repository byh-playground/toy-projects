class Balance {
    static columns = 7;
    static rows = [8, 13, 21, 34, 55];
    static openingRows = [8, 12, 15, 16, 16];
    static intervalMs = [500, 340, 175, 118, 100];
    static marchSpeed = [40, 55, 68, 84, 100];
    static bossEvery = 10;
    static stages = this.rows.map((rows, i) => ({
        total: rows * this.columns,
        opening: this.openingRows[i],
        speed: this.marchSpeed[i],
        spacing: this.intervalMs[i],
    }));
    static startingGold = 10;
    static prices = [
        [10, 40, 125, 320, 760, 1450],
        [80, 600],
        [35, 155, 460, 1100],
    ];
    static speed = [1, 1.22, 1.36, 1.5, 1.65, 1.8, 2];
    static strength = [1, 1.06, 1.14, 1.22, 1.3];
    static cost(levels) {
        return levels.map((lv, i) => this.prices[i][lv - 1] ?? 0);
    }
}
