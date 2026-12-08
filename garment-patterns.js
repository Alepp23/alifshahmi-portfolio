/* Reconstruct the hanging volume from its front, back and side silhouettes.
   Each horizontal ring uses the same collar-to-hem coordinate in all three views. */
function makeHangingGarment(views, category) {
  const columns = 72;
  const dimensions = { tshirt: 1.053, kemeja: 1.059, jersey: 1.061 };
  const height = dimensions[category];
  const front = atob(views.front.bounds);
  const back = atob((views.back || views.front).bounds);
  const side = atob(views.side.bounds);
  const rows = front.length / 2 - 1;
  const vertices = [], indices = [];

  function edge(contour, row, end) {
    return contour.charCodeAt(row * 2 + end) / 255;
  }
  for (let row = 0; row <= rows; row++) {
    const v = row / rows;
    const textureY = (8 + 622 * v) / 640;
    const left = edge(front,row,0), right = edge(front,row,1);
    const backLeft = edge(back,row,0), backRight = edge(back,row,1);
    const near = edge(side,row,0), far = edge(side,row,1);
    for (let col = 0; col <= columns; col++) {
      const around = 2 * Math.PI * col / columns;
      const across = Math.sin(around), depth = Math.cos(around);
      // Broad front and back panels meet a rounded side seam on an empty hanging garment.
      const panelX = Math.sign(across)*Math.pow(Math.abs(across),.34);
      const panelZ = Math.sign(depth)*Math.pow(Math.abs(depth),.52);
      const u = (1 + panelX) / 2;
      const fu = left + (right - left) * u;
      const bu = backRight - (backRight - backLeft) * u;
      const su = near + (far - near) * (1 + panelZ) / 2;
      const frontX = (fu - .5) * views.front.width / 622;
      const backX = (.5 - bu) * (views.back || views.front).width / 622;
      const x = views.back ? (frontX + backX) * .5 + (frontX - backX) * depth * .5 : frontX;
      const sideX = (su - .5) * views.side.width / 622 * .82;
      vertices.push(x * height, -.041 + v * height, sideX * height, fu, bu, su, textureY, depth, near);
      if (row < rows && col < columns) {
        const a = row * (columns + 1) + col, b = a + columns + 1;
        indices.push(a,b,a+1,a+1,b,b+1);
      }
    }
  }
  return { vertices: new Float32Array(vertices), indices: new Uint16Array(indices) };
}
