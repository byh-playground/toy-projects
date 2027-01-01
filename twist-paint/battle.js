function createBattle() {
  const ink = '#211f42', cream = '#fff7d8', ground = 538;
  let kills = 0, t = 0, serial = 0;
  let team = [], foes = [], sparks = [], rewards = [];
  function queue() {
    while (foes.length < 6) {
      const boss = ++serial % 10 === 0, r = boss ? 32 : 19;
      const max = (boss ? 6 : 2) * (1 + .08 * Math.floor((serial-1)/10));
      const prev = foes.at(-1);
      foes.push({boss, r, hp:max, max, hit:0, n:serial, x:prev ? prev.x + prev.r + r + 11 : 249});
    }
  }
  queue();
  function burst(x,y,color,n,speed) {
    for (let i = 0; i<n; i++) {
      const angle = Math.random()*Math.PI, v = speed*(.3+.7*Math.random());
      sparks.push({x,y,dx:v*Math.cos(angle),dy:-v*Math.sin(angle),color,r:1.6+Math.random()*3,life:.22+Math.random()*.2});
    }
  }
  function spawn(x,r) {
    team.push({x,r,age:0});
    burst(x,ground-4,'#00c9ff',6,95);
  }
  function step(dt) {
    t += dt;
    let front;
    for (const e of foes) {
      const dest = front ? front.x+front.r+e.r+11 : 225;
      e.x = Math.max(dest, e.x-165*dt);
      e.hit = Math.max(0,e.hit-dt);
      front = e;
    }
    team = team.filter(a => {
      a.age += dt;
      if (a.age < .14) return true;
      a.x += 195*dt;
      const e = foes[0];
      if (a.x+a.r < e.x-e.r*.87) return true;
      burst(a.x,ground-16,'#00c9ff',11,180);
      burst(a.x+8,ground-23,'#fff8bc',5,154);
      e.hit = .16;
      e.hp -= (a.r/14)**2;
      if (e.hp <= .00001) {
        burst(e.x,ground-e.r,'#7651d4',15,209);
        rewards.push({x:e.x,y:ground-2*e.r-9,age:0,amount:e.boss?25:5});
        foes.shift();
        kills++;
        queue();
      }
      return false;
    });
    rewards = rewards.filter(f=>(f.age+=dt)<.8);
    sparks = sparks.filter(p=>{
      p.x += p.dx*dt; p.y += p.dy*dt; p.dy += 510*dt;
      return (p.life-=dt)>0 && p.y < ground+2;
    });
  }
  function draw(c) {
    c.save();
    c.lineCap = c.lineJoin = 'round';
    function paint(color, width=0) {
      c.fillStyle=color; c.fill();
      if (width) { c.strokeStyle=ink; c.lineWidth=width; c.stroke(); }
    }
    function oval(x,y,w,h,color,l=0) {
      c.beginPath(); c.ellipse(x,y,w,h,0,0,Math.PI*2); paint(color,l);
    }
    function path(d,col,l=0) {
      const p=new Path2D(d);
      if(l>=2){
        c.save();
        c.translate(2,3);
        c.strokeStyle='#30263d55';c.lineWidth=l+7;c.stroke(p);
        c.restore();
        c.strokeStyle='#fffefa';c.lineWidth=l+6;c.stroke(p);
        l=1.6;
      }
      c.fillStyle=col; c.fill(p);
      if(l){ c.strokeStyle=ink; c.lineWidth=l; c.stroke(p); }
    }
    function bar(x,y,w,h,color) {
      c.beginPath();c.roundRect(x,y,w,h,3);paint(color);
    }
    for (const e of foes) {
      if(e.x>465) continue;
      const hop=Math.abs(Math.sin(t*4+e.n))*3;
      const k=e.hit/.16;
      oval(e.x,ground+2,e.r*1.24,5,'#37244968');
      c.save();
      c.translate(e.x+Math.sin(k*Math.PI)*7,ground-hop);
      const s=e.r/20;
      c.scale(s*(1+.15*k),s*(1-.2*k));
      path('M-18 -7 Q-22 -12 -17 -21 L-22 -28 L-11 -27 L-10 -37 L-2 -31 L5 -40 L9 -31 L20 -34 L17 -24 L24 -20 L19 -16 Q23 -3 13 -3 Q8 3 3 -3 L-6 -3 Q-15 3 -18 -7Z',k>.72?'#ff967b':'#473675',3);
      path('M-16 -24 L-9 -24 L-8 -31 L-1 -26 L4 -34 L7 -26 L15 -29 L13 -23 Q5 -28 -16 -20Z','#8963d3');
      path('M-17 -21 L-5 -16 Q-7 -8 -14 -12 Q-17 -14 -17 -21 M-1 -16 L12 -22 Q12 -12 4 -11 Q0 -11 -1 -16',cream,1.7);
      oval(-12,-16,1.6,2.6,ink);oval(4,-16,1.6,2.6,ink);
      if(e.boss)path('M-13 -32 L-16 -46 L-5 -40 L0 -50 L6 -40 L16 -46 L12 -32Z','#ffd03e',2);
      c.restore();
      if(e===foes[0] || e.boss) {
        const w=e.r*2.1,y=ground-e.r*(e.boss?2.6:2.1)-11;
        bar(e.x-w/2,y,w,7,ink);
        bar(e.x-w/2+1.5,y+1.5,(w-3)*e.hp/e.max,4,e.boss?'#ffcc42':'#ff677f');
      }
    }
    for(const a of team) {
      const phase=Math.max(0,a.age-.14)*Math.PI/.33;
      const jump=16*Math.abs(Math.sin(phase)), s=a.r/16;
      const squash=Math.max(0,1-a.age/.14)*.5-.1*jump/16;
      oval(a.x,ground+2,a.r*1.14,4.5,'#172a5466');
      c.save(); c.translate(a.x,ground-jump);
      c.scale(s*(1+squash),s*(1-squash));
      path('M-17 -8 Q-17 -17 -10 -23 Q-6 -26 -9 -32 Q-1 -31 3 -26 Q15 -24 17 -10 Q18 0 7 -1 L-8 -1 Q-17 0 -17 -8Z','#00c9ff',2.8);
      path('M-15 -10 Q-8 -3 15 -10 Q15 -2 6 -3 L-9 -3 Q-15 -3 -15 -10','#1685ee');
      oval(-7,-21,3.6,2.6,'white');oval(-11,-16,1.5,1.5,'white');
      oval(1,-14,2.2,4,ink);oval(11,-14,2.2,4,ink);
      c.restore();
    }
    for (const p of sparks) {
      const r=p.r*Math.min(1,p.life*6);
      oval(p.x,p.y,r,r,p.color);
    }
    for (const f of rewards) {
      c.globalAlpha=Math.min(1,(.8-f.age)*5);
      c.font='900 18px sans-serif'; c.textAlign='center';
      c.strokeStyle=ink;c.lineWidth=4;c.fillStyle='#ffe15b';
      const y=f.y-47*Math.sqrt(f.age);
      c.strokeText('+'+f.amount,f.x,y); c.fillText('+'+f.amount,f.x,y);
    }
    c.restore();
  }
  return {spawn,step,draw,get kills(){return kills}};
}
