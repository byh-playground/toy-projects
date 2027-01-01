function buildCore(scene, x) {
    const T = THREE,
        pedestal = new T.Group();
    scene.add(pedestal);
    pedestal.position.x = x;
    function band(y, top, base, h, color) {
        const obj = new T.Mesh(new T.CylinderGeometry(top, base, h, 12), new T.MeshStandardMaterial({ color }));
        obj.position.y = y;
        pedestal.add(obj);
    }
    band(3, 33, 36, 6, 0x31304f);
    band(8, 31, 32, 5, 0xffb634);
    band(13, 28, 29, 6, 0x254975);
    band(17, 26, 28, 3, 0xffed99);
    const gem = new T.Mesh(
        new T.OctahedronGeometry(21),
        new T.MeshStandardMaterial({
            color: 0x04e9ff,
            flatShading: true,
            emissive: 0x046fac,
            roughness: 0.25,
        }),
    );
    gem.scale.y = 1.24;
    pedestal.add(gem);
    const hoop = new T.Mesh(new T.TorusGeometry(23, 1.9, 8, 32), new T.MeshBasicMaterial({ color: 0xffe777 }));
    hoop.rotation.x = 1.28;
    pedestal.add(hoop);
    const core = { x, y: 0, z: 0, r: 33, hp: 100, max: 100, hit: 0, core: true };
    core.draw = (t) => {
        gem.rotation.y = t * 1.5;
        gem.position.y = 39 + 3 * Math.sin(t * 3);
        hoop.position.y = gem.position.y;
        hoop.rotation.y = t;
        gem.material.color.setHex(core.hit > 0 ? 0xff4923 : 0x04e9ff);
        gem.material.emissive.setHex(core.hit > 0 ? 0xb12513 : 0x046fac);
        pedestal.position.x = x + core.hit * 22 * Math.sin(t * 80);
        gem.visible = hoop.visible = core.hp > 0;
    };
    return core;
}
