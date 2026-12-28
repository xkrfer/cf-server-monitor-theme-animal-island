// A monotone cubic passes through the samples without creating new peaks.
function tangent(left, right) {
  if (left * right <= 0) return 0
  return (2 * left * right) / (left + right)
}

const point = (x, y) => x.toFixed(3) + ',' + y.toFixed(3)

// A null point breaks both the stroke and the fill, including on mini charts.
export function smoothCurve(points, baseline, fill = true) {
  let path = ''
  let area = ''
  const singles = []
  let start = 0
  while (start < points.length) {
    const first = points[start]
    if (!first) {
      start++
      continue
    }
    let end = start
    const slopes = []
    while (points[end + 1] && points[end + 1][0] > points[end][0]) {
      const [x, y] = points[end]
      const [nx, ny] = points[end + 1]
      slopes.push((ny - y) / (nx - x))
      end++
    }
    if (start === end) {
      singles.push(first)
    } else {
      let segment = 'M' + point(...first)
      let slope = slopes[0]
      for (let i = start; i < end; i++) {
        const [x, y] = points[i]
        const [nx, ny] = points[i + 1]
        const step = (nx - x) / 3
        const j = i - start
        const next = i + 1 === end ? slopes[j] : tangent(slopes[j], slopes[j + 1])
        segment += 'C' + point(x + step, y + slope * step) + ' '
        segment += point(nx - step, ny - next * step) + ' ' + point(nx, ny)
        slope = next
      }
      path += segment
      if (fill) area += segment + 'V' + baseline + 'H' + first[0].toFixed(3) + 'Z'
    }
    start = end + 1
  }
  return { path, area, singles }
}
