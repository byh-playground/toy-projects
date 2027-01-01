// The fixed pose lane holds ordinary frames. Oversized frames travel intact
// on the reliable channel, so the transfer budget is never a population limit.
const toyPoseKeys = [
    'time',
    'a',
    'swelling',
    'flow',
    'front',
    'tail',
    'held',
    'open',
    'release',
    'coins',
    'kills',
    'stage',
    'total',
    'seed',
    'cleared',
    'hp',
    'hit',
];
const toyUnitKeys = [
    'id',
    'x',
    'y',
    'z',
    'r',
    'hostile',
    'boss',
    'hp',
    'max',
    'hit',
    'wind',
    'recoil',
    'ux',
    'uz',
    'age',
];
const toyRuntime = `
export function createSimulationRuntime(io, {fields, unitFields, frameBytes}){
  const sim = new ToySimulation(crypto.getRandomValues(new Uint32Array(1))[0])
  let tick = 0, last = performance.now(), debt = 0
  function publish(){
    const pose = sim.snapshot()
    if(pose.bursts.length || pose.deaths.length)
      io.emit({bursts:pose.bursts,deaths:pose.deaths})
    const size = 8 + fields.length + pose.units.length*unitFields.length
    function write(bytes){
      const row = new Float64Array(bytes.buffer,bytes.byteOffset,size)
      let i=0
      row[i++]=tick
      for(const field of fields)row[i++]=pose[field]
      row.set(pose.lv,i);i+=3
      row.set(pose.cost,i);i+=3
      row[i++]=pose.units.length
      for(const u of pose.units)for(const field of unitFields)row[i++]=u[field]
    }
    if(size*8<=frameBytes)io.publish(write)
    else{
      const bytes = new Uint8Array(size*8)
      write(bytes)
      io.emit({largePose:bytes})
    }
  }
  const tickRate=120,stepSeconds=1/tickRate
  function update(){
    const now=performance.now()
    debt+=Math.min((now-last)*.001,.12)
    last=now
    while(debt>=stepSeconds){sim.step(stepSeconds);tick++;debt-=stepSeconds}
    publish()
  }
  const timer=setInterval(update,1000/60)
  publish()
  return {command(value){sim.input(value)},close(){clearInterval(timer)}}
}
`;
async function createToyHost(workerSource, onFrame, onError = console.error) {
    const makeUrl = (parts) => URL.createObjectURL(new Blob(parts, { type: 'text/javascript' }));
    const sdk = GameKit.workerSource;
    const workerUrl = workerSource ? makeUrl([sdk, '\nGameKit.simulationHost.installSimulationWorker();']) : null;
    const runtimeModuleUrl = makeUrl([workerSource ? sdk + '\n' + workerSource : '', '\n', toyRuntime]);
    const cleanup = () => {
        URL.revokeObjectURL(runtimeModuleUrl);
        if (workerUrl) URL.revokeObjectURL(workerUrl);
    };
    let host,
        lastTick = -1,
        largePose = null,
        bursts = [],
        deaths = [];
    try {
        const frameBytes = 256 * 1024;
        host = await GameKit.simulationHost.createSimulationHost({
            workerUrl,
            runtimeModuleUrl,
            frameBytes,
            init: { fields: toyPoseKeys, unitFields: toyUnitKeys, frameBytes },
            onError,
            onEvent(e) {
                if (e.largePose) largePose = e.largePose;
                else {
                    bursts = bursts.concat(e.bursts);
                    deaths = deaths.concat(e.deaths);
                }
            },
        });
    } catch (error) {
        cleanup();
        throw error;
    }
    if (host.mode === 'inline')
        console.warn('Toy simulation inline fallback', { protocol: location.protocol, workerUrl: !!workerUrl });
    function decode(bytes) {
        const row = new Float64Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 8);
        if (row[0] <= lastTick) return;
        lastTick = row[0];
        let i = 1;
        const frame = { bursts, deaths, units: [] };
        bursts = [];
        deaths = [];
        for (const field of toyPoseKeys) frame[field] = row[i++];
        for (const flag of ['held', 'open', 'release', 'cleared']) frame[flag] = !!frame[flag];
        frame.lv = [row[i++], row[i++], row[i++]];
        frame.cost = [row[i++], row[i++], row[i++]];
        const count = row[i++];
        for (let n = 0; n < count; n++) {
            const unit = {};
            for (const field of toyUnitKeys) unit[field] = row[i++];
            unit.hostile = !!unit.hostile;
            unit.boss = !!unit.boss;
            frame.units.push(unit);
        }
        onFrame(frame);
    }
    return {
        mode: host.mode,
        send: (obj) => host.send(obj),
        readFrame() {
            host.readFrame(decode);
            if (largePose) {
                decode(largePose);
                largePose = null;
            }
        },
        async dispose() {
            try {
                await host.close();
            } finally {
                cleanup();
            }
        },
    };
}
