function animatePageTurn(canvas, current, next, direction, coverTurn) {
  const area = canvas.parentElement;
  const { width, height } = area.getBoundingClientRect();
  const styles = getComputedStyle(area);
  const inset = parseFloat(styles.paddingLeft);
  const density = Math.min(devicePixelRatio,2);
  canvas.width = Math.round(width*density);
  canvas.height = Math.round(height*density);
  const ctx = canvas.getContext("2d");
  ctx.scale(density,density);

  function fit(image) {
    const scale = Math.min((width-2*inset)/image.naturalWidth,(height-2*inset)/image.naturalHeight,1);
    const w = image.naturalWidth*scale;
    const h = image.naturalHeight*scale;
    return {x:(width-w)/2,y:(height-h)/2,w,h};
  }
  const old = fit(current);
  const incoming = fit(next);
  const origin = direction > 0 ? old.x : width-old.x-old.w;
  const bands = 48;
  const strips = 18;

  function drawCover(progress) {
    const opening = direction > 0 ? progress : 1-progress;
    const coverImage = direction > 0 ? current : next;
    const spreadImage = direction > 0 ? next : current;
    const cover = direction > 0 ? old : incoming;
    const spread = direction > 0 ? incoming : old;
    const firstLeaf = spread.w/2;
    const angle = Math.PI*opening;
    const positioning = Math.min(1,opening*2);
    const layout = positioning*positioning*(3-2*positioning);
    const center = cover.x + (spread.x+firstLeaf-cover.x)*layout;
    const pageWidth = cover.w + (firstLeaf-cover.w)*layout;
    const top = cover.y + (spread.y-cover.y)*layout;
    const pageHeight = cover.h + (spread.h-cover.h)*layout;
    const lift = Math.sin(angle);
    const front = opening < .5;
    const edge = center + pageWidth*Math.cos(angle)/(1-.24*lift);
    const right = cover.x+cover.w + (spread.x+spread.w-cover.x-cover.w)*layout;
    const left = Math.min(center,edge);
    ctx.fillStyle = styles.backgroundColor;
    ctx.fillRect(0,0,width,height);
    ctx.save();
    ctx.beginPath();
    ctx.rect(left,top,right-left,pageHeight);
    ctx.clip();
    ctx.drawImage(spreadImage,spread.x,spread.y,spread.w,spread.h);
    const shadow = ctx.createLinearGradient(center,0,center+pageWidth*.46,0);
    shadow.addColorStop(0,"rgba(28,21,16," + .33*lift + ")");
    shadow.addColorStop(1,"rgba(28,21,16,0)");
    ctx.fillStyle = shadow;
    ctx.fillRect(center,top,pageWidth*.46,pageHeight);
    ctx.restore();

    // A rigid cover rotates around its spine. The left spread is printed on its reverse.
    const source = front ? coverImage : spreadImage;
    const sourceWidth = source.naturalWidth * (front ? 1 : .5);
    const count = 72;
    function project(u) {
      const perspective = 1/(1-.24*lift*u);
      return {x:center+pageWidth*Math.cos(angle)*u*perspective,h:pageHeight*perspective};
    }
    for (let i=0;i<count;i++) {
      const a = project(i/count);
      const b = project((i+1)/count);
      const stripWidth = Math.max(.55,Math.abs(b.x-a.x)+.55);
      const x = Math.min(a.x,b.x);
      const h = (a.h+b.h)/2;
      const y = top+(pageHeight-h)/2;
      const u = front ? i/count : 1-(i+1)/count;
      ctx.drawImage(source,sourceWidth*u,0,sourceWidth/count,source.naturalHeight,x,y,stripWidth,h);
      ctx.fillStyle = "rgba(23,18,14," + lift*(.11+.15*i/count) + ")";
      ctx.fillRect(x,y,stripWidth,h);
    }
  }

  function draw(progress) {
    ctx.clearRect(0,0,width,height);
    ctx.fillStyle = styles.backgroundColor;
    ctx.fillRect(0,0,width,height);
    const reveal = Math.min(1,progress*1.5);
    const clipWidth = old.w+(incoming.w-old.w)*reveal;
    const clipHeight = old.h+(incoming.h-old.h)*reveal;
    ctx.save();
    ctx.beginPath();
    ctx.rect((width-clipWidth)/2,(height-clipHeight)/2,clipWidth,clipHeight);
    ctx.clip();
    ctx.drawImage(next,incoming.x,incoming.y,incoming.w,incoming.h);
    ctx.restore();
    ctx.save();
    if (direction < 0) {
      ctx.translate(width,0);
      ctx.scale(-1,1);
    }
    ctx.translate(origin,old.y);

    const bend = Math.sin(Math.PI*progress);
    const radius = Math.min(old.w*.115,72)*(0.35 + .65*bend);
    const diagonal = old.w*.105*bend;
    const crease = old.w * (1-progress) - Math.PI*radius*progress;
    for (let row=0;row<bands;row++) {
      const fraction = row/bands;
      const y = fraction*old.h;
      const h = Math.min(old.h-y,old.h/bands+.75);
      const fold = crease + diagonal*(.5-fraction);
      const flatWidth = Math.max(0,Math.min(old.w,fold));
      const sourceY = fraction*current.naturalHeight;
      const sourceH = h/old.h*current.naturalHeight;

      // The page beneath is stationary. Its shadow follows the lifted edge.
      const shadow = ctx.createLinearGradient(fold-radius*.2,0,fold+radius*1.6,0);
      shadow.addColorStop(0,"rgba(36,25,18,0)");
      shadow.addColorStop(.24,"rgba(36,25,18," + .31*bend + ")");
      shadow.addColorStop(1,"rgba(36,25,18,0)");
      ctx.fillStyle = shadow;
      ctx.fillRect(Math.max(0,fold-radius*.2),y,radius*1.7,h);

      if (flatWidth > 0) drawStrip(0,flatWidth,0,flatWidth);
      for (let strip=0;strip<strips;strip++) {
        const angle = strip/strips*Math.PI/2;
        const end = (strip+1)/strips*Math.PI/2;
        const a = Math.max(0,fold+angle*radius);
        const b = Math.min(old.w,fold+end*radius);
        if (a >= b) continue;
        const left = fold + radius*Math.sin((a-fold)/radius);
        const span = fold + radius*Math.sin((b-fold)/radius)-left;
        drawStrip(a,b-a,left,span+.8);
        ctx.fillStyle = "rgba(37,28,22," + .28*bend*Math.sin(end) + ")";
        ctx.fillRect(left,y,span+.8,h);
      }

      // At the lip, the folded paper shows a shaded reverse with faint ink show-through.
      const backStart = Math.max(0,fold + radius*Math.PI/2);
      const backEnd = Math.min(old.w,fold + radius*Math.PI);
      if (backEnd > backStart) {
        const right = fold + radius*Math.sin((backStart-fold)/radius);
        const left = fold + radius*Math.sin((backEnd-fold)/radius);
        const lip = ctx.createLinearGradient(left,0,right,0);
        lip.addColorStop(0,"#aba197");
        lip.addColorStop(.36,"#dfd8cf");
        lip.addColorStop(.76,"#f3eee7");
        lip.addColorStop(1,"#c2b7ab");
        ctx.save();
        ctx.globalAlpha = Math.min(1,bend*2.8);
        ctx.fillStyle = lip;
        ctx.fillRect(left,y,right-left+.6,h);
        ctx.globalAlpha *= .16;
        drawStrip(backStart,backEnd-backStart,left,right-left+.6);
        ctx.restore();
      }

      function drawStrip(from,sourceWidth,x,destinationWidth) {
        const start = direction > 0 ? from : old.w-from-sourceWidth;
        const sx = start/old.w*current.naturalWidth;
        const sw = sourceWidth/old.w*current.naturalWidth;
        if (direction > 0) {
          ctx.drawImage(current,sx,sourceY,sw,sourceH,x,y,destinationWidth,h);
        } else {
          ctx.save();
          ctx.translate(2*x+destinationWidth,0);
          ctx.scale(-1,1);
          ctx.drawImage(current,sx,sourceY,sw,sourceH,x,y,destinationWidth,h);
          ctx.restore();
        }
      }
    }
    ctx.restore();
  }

  let frame;
  let settle;
  const finished = new Promise(resolve => { settle = resolve; });
  let start;
  canvas.hidden = false;
  const paint = coverTurn ? drawCover : draw;
  paint(0);
  function step(now) {
    start ??= now;
    const time = Math.min(1,(now-start)/(coverTurn ? 670 : 530));
    const progress = time*time*(3-2*time);
    paint(progress);
    if (time < 1) frame = requestAnimationFrame(step);
    else settle(true);
  }
  frame = requestAnimationFrame(step);
  return {
    finished,
    cancel() {
      cancelAnimationFrame(frame);
      canvas.hidden = true;
      settle(false);
    }
  };
}
