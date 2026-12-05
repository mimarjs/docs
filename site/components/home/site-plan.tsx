// The welcome page's drawing: an isometric site plan. Mimar's mark stands in the middle as a building on a plinth, the
// parts of the framework stand around it on plinths of their own, and traces run between them. Every shape is
// worked out here from points in space, so a change is a change of numbers. The colors are CSS variables, set for each
// theme in global.css.

type Point = readonly [x: number, y: number, z: number]

const unit = 22
const cos30 = Math.cos(Math.PI / 6)
const width = 1280
const height = 544
const originX = 640
const originY = 292

/** Where a point in space lands on the page: x runs down to the right, y down to the left, z straight up. */
function project([x, y, z]: Point): [number, number] {
    return [originX + (x - y) * cos30 * unit, originY + (x + y) * 0.5 * unit - z * unit]
}

/** The point on the ground that lands `dx`, `dy` pixels from the middle of the drawing. */
function ground(dx: number, dy: number): [number, number] {
    const across = dx / (cos30 * unit)
    const down = dy / (0.5 * unit)
    return [(across + down) / 2, (down - across) / 2]
}

const round = (value: number) => Math.round(value * 10) / 10

function path(points: readonly Point[], close = true): string {
    const d = points.map((point, index) => `${index === 0 ? 'M' : 'L'}${project(point).map(round).join(' ')}`).join('')
    return close ? `${d}Z` : d
}

function length(points: readonly Point[]): number {
    let total = 0
    for (let index = 1; index < points.length; index++) {
        const [ax, ay] = project(points[index - 1] as Point)
        const [bx, by] = project(points[index] as Point)
        total += Math.hypot(bx - ax, by - ay)
    }
    return Math.round(total)
}

/** One of the drawing's colors, by its name in global.css. */
const color = (name: string) => `var(--plan-${name})`

/** A box from (x, y, z), `w` along x, `d` along y and `h` up: the three faces that face the viewer. */
function Box({ at: [x, y, z], size: [w, d, h], top = color('top') }: { at: Point; size: Point; top?: string }) {
    return (
        <g style={{ stroke: color('edge') }} strokeWidth="0.75" strokeLinejoin="round">
            <path
                d={path([
                    [x, y + d, z],
                    [x + w, y + d, z],
                    [x + w, y + d, z + h],
                    [x, y + d, z + h],
                ])}
                style={{ fill: color('left') }}
            />
            <path
                d={path([
                    [x + w, y, z],
                    [x + w, y + d, z],
                    [x + w, y + d, z + h],
                    [x + w, y, z + h],
                ])}
                style={{ fill: color('right') }}
            />
            <path
                d={path([
                    [x, y, z + h],
                    [x + w, y, z + h],
                    [x + w, y + d, z + h],
                    [x, y + d, z + h],
                ])}
                style={{ fill: top }}
            />
        </g>
    )
}

/** A square plinth centred on (x, y). */
function Plinth({ x, y, size, h, z = 0 }: { x: number; y: number; size: number; h: number; z?: number }) {
    return <Box at={[x - size / 2, y - size / 2, z]} size={[size, size, h]} />
}

/** An upright cylinder on (x, y): an ellipse on top, a rounded side below it. */
function Cylinder({ x, y, z, r, h, ring = false }: { x: number; y: number; z: number; r: number; h: number; ring?: boolean }) {
    const [bottomX, bottomY] = project([x, y, z])
    const [, topY] = project([x, y, z + h])
    const rx = round(Math.SQRT2 * r * cos30 * unit)
    const ry = round(Math.SQRT2 * r * 0.5 * unit)
    const left = round(bottomX - rx)
    const right = round(bottomX + rx)
    return (
        <g style={{ stroke: color('edge') }} strokeWidth="0.75">
            <path
                d={`M${left} ${round(topY)}L${left} ${round(bottomY)}A${rx} ${ry} 0 0 0 ${right} ${round(bottomY)}L${right} ${round(topY)}Z`}
                fill="url(#site-plan-cylinder)"
            />
            <ellipse
                cx={round(bottomX)}
                cy={round(topY)}
                rx={rx}
                ry={ry}
                style={{ fill: color('top'), stroke: ring ? color('accent') : color('edge') }}
            />
        </g>
    )
}

/** A lit line: a thin bright stroke over a wide faint one. */
function Lit({ points, close = false }: { points: readonly Point[]; close?: boolean }) {
    const d = path(points, close)
    return (
        <g fill="none" strokeLinejoin="round" strokeLinecap="square">
            <path d={d} style={{ stroke: color('accent') }} strokeWidth="5" strokeOpacity="0.12" />
            <path d={d} style={{ stroke: color('accent') }} strokeWidth="1.25" strokeOpacity="0.85" />
        </g>
    )
}

// Mimar's mark as a building, facing the viewer square on so that its front is the mark itself: the two halves of the
// cut square stand on the plinth, and the slopes of the V show as their tops. Along the front, a unit of the drawing is
// 2·cos 30° / √2 wider than it is tall, so the mark is narrowed by that much to stay square.
const scale = 0.36
const depth = 1.4
const plinthTop = 0.75
const widen = (2 * cos30) / Math.SQRT2

/** A point of the mark, on its 20-unit square (a across, b down), `back` units behind the front of the building. */
function mark(a: number, b: number, back = 0): Point {
    const across = ((a - 10) * scale) / widen / Math.SQRT2
    const forward = (depth / 2 - back) / Math.SQRT2
    return [across + forward, -across + forward, plinthTop + (20 - b) * scale]
}

function Building() {
    const halves = [
        { face: [mark(0, 0), mark(8.5, 8.5), mark(8.5, 20), mark(0, 20)], slope: [mark(0, 0), mark(8.5, 8.5)] },
        { face: [mark(20, 0), mark(11.5, 8.5), mark(11.5, 20), mark(20, 20)], slope: [mark(20, 0), mark(11.5, 8.5)] },
    ] as const
    return (
        <g strokeLinejoin="round" strokeWidth="0.75">
            {halves.map(({ slope: [from, to] }) => (
                <path
                    key={path([from, to], false)}
                    d={path([
                        from,
                        to,
                        [to[0] - depth / Math.SQRT2, to[1] - depth / Math.SQRT2, to[2]],
                        [from[0] - depth / Math.SQRT2, from[1] - depth / Math.SQRT2, from[2]],
                    ])}
                    style={{ fill: color('mark-top'), stroke: color('mark-top') }}
                />
            ))}
            {halves.map(({ face }) => (
                <path key={path(face)} d={path(face)} style={{ fill: color('mark'), stroke: color('mark') }} />
            ))}
            {halves.map(({ slope }) => (
                <path key={path(slope, false)} d={path(slope, false)} fill="none" style={{ stroke: color('mark-top') }} strokeWidth="1" />
            ))}
        </g>
    )
}

// The parts of the framework, each on its plinth, placed by where they land on the page.
// Its trace leaves along x or y first, on one of the three lines of that side's bus.
const parts = [
    { kind: 'routes', label: 'routes/web.ts', at: ground(-330, -95), first: 'x', lane: 0 },
    { kind: 'database', label: 'database/', at: ground(330, -95), first: 'y', lane: 0 },
    { kind: 'tests', label: 'tests/', at: ground(-575, 15), first: 'x', lane: -1 },
    { kind: 'migrations', label: 'database/migrations/', at: ground(575, 15), first: 'y', lane: -1 },
    { kind: 'auth', label: 'app/policies/', at: ground(-310, 125), first: 'x', lane: 1 },
    { kind: 'pages', label: 'resources/js/pages/', at: ground(310, 125), first: 'y', lane: 1 },
] as const

const partSize = 3.4
const partHeight = 0.35
// The parts are drawn on the grid and then enlarged around their middle: a projection keeps its shape when scaled.
const partScale = 1.35

/** A part on its plinth, enlarged around the middle of its plinth. */
function Placed({ part }: { part: (typeof parts)[number] }) {
    const [x, y] = part.at
    const [cx, cy] = project([x, y, 0]).map(round) as [number, number]
    return (
        <g transform={`translate(${cx} ${cy}) scale(${partScale}) translate(${-cx} ${-cy})`}>
            <Plinth x={x} y={y} size={partSize} h={partHeight} />
            <Part kind={part.kind} at={part.at} />
        </g>
    )
}

// A pulse runs along every trace at the same speed, in pixels a second, so a short trace is crossed sooner; the pulses
// start a little apart, so no two run side by side.
const pulseSpeed = 220
const pulseTime = (points: readonly Point[]) => round((length(points) + 28) / pulseSpeed)

// Plain blocks at the back of the plan, for the parts of an application that are not drawn: the fade takes most of them.
const background = [
    { at: ground(-170, -215), size: [4.2, 2.6, 0.45] },
    { at: ground(205, -222), size: [2.2, 2.2, 1.7] },
    { at: ground(-520, -175), size: [3.2, 3.2, 0.3] },
    { at: ground(545, -180), size: [3, 4.4, 0.3] },
] as const

function Part({ kind, at: [x, y] }: { kind: (typeof parts)[number]['kind']; at: readonly [number, number] }) {
    const z = partHeight
    switch (kind) {
        case 'routes':
            // One path in, three handlers out.
            return (
                <>
                    <Lit
                        points={[
                            [x - 1.35, y, z],
                            [x - 0.4, y, z],
                            [x + 0.2, y - 0.95, z],
                            [x + 1.05, y - 0.95, z],
                        ]}
                    />
                    <Lit
                        points={[
                            [x - 0.4, y, z],
                            [x + 1.05, y, z],
                        ]}
                    />
                    <Lit
                        points={[
                            [x - 0.4, y, z],
                            [x + 0.2, y + 0.95, z],
                            [x + 1.05, y + 0.95, z],
                        ]}
                    />
                    {[-0.95, 0, 0.95].map((dy) => (
                        <Box key={dy} at={[x + 1.05, y + dy - 0.22, z]} size={[0.44, 0.44, 0.3]} />
                    ))}
                </>
            )
        case 'database':
            return (
                <>
                    {[0, 1, 2].map((level) => (
                        <Cylinder key={level} x={x} y={y} z={z + level * 0.52} r={1.05} h={0.42} ring={level === 2} />
                    ))}
                </>
            )
        case 'tests':
            // A checklist printed on the plinth: a lit tick, then the test's line.
            return (
                <>
                    {[-0.95, 0, 0.95].map((dy) => (
                        <g key={dy}>
                            <Lit
                                points={[
                                    [x - 1.3 + dy * 0.05, y + dy - 0.15, z],
                                    [x - 1.0, y + dy + 0.2, z],
                                    [x - 0.55, y + dy - 0.35, z],
                                ]}
                            />
                            <path
                                d={path(
                                    [
                                        [x - 0.15, y + dy, z],
                                        [x + 1.25, y + dy, z],
                                    ],
                                    false,
                                )}
                                style={{ stroke: color('trace') }}
                                strokeWidth="2"
                                strokeLinecap="square"
                            />
                        </g>
                    ))}
                </>
            )
        case 'migrations':
            // Steps: each migration a layer on the last, the newest lit.
            return (
                <>
                    {[3, 2.3, 1.6, 0.9].map((w, step) => (
                        <Box
                            key={w}
                            at={[x - 1.5, y - 1.5, z + step * 0.3]}
                            size={[w, 3, 0.3]}
                            top={step === 3 ? color('accent') : color('top')}
                        />
                    ))}
                </>
            )
        case 'auth':
            // Someone: a body and a head.
            return (
                <>
                    <Cylinder x={x} y={y} z={z} r={0.95} h={0.6} />
                    <Cylinder x={x} y={y} z={z + 0.6} r={0.46} h={0.55} ring />
                </>
            )
        case 'pages': {
            // A page standing up, its title bar lit.
            const wall = y + 0.1
            const rect = (s0: number, s1: number, t0: number, t1: number): Point[] => [
                [x - 1.3 + s0, wall, z + t0],
                [x - 1.3 + s1, wall, z + t0],
                [x - 1.3 + s1, wall, z + t1],
                [x - 1.3 + s0, wall, z + t1],
            ]
            return (
                <>
                    <Box at={[x - 1.3, y - 0.1, z]} size={[2.6, 0.2, 1.75]} />
                    <Lit
                        points={[
                            [x - 1.15, wall, z + 1.5],
                            [x + 1.15, wall, z + 1.5],
                        ]}
                    />
                    <path d={path(rect(0.2, 1.2, 0.25, 1.25))} style={{ fill: color('detail') }} />
                    <path d={path(rect(1.4, 2.4, 0.85, 1.25))} style={{ fill: color('detail') }} />
                    <path d={path(rect(1.4, 2.4, 0.25, 0.65))} style={{ fill: color('detail-soft') }} />
                </>
            )
        }
    }
}

/** A dimension line, as on a drawing: extension lines from the edge, ticks at the ends, the length in the middle. */
function Dimension({ from, to, offset, label }: { from: Point; to: Point; offset: Point; label: string }) {
    const shift = (point: Point, by: number): Point => [point[0] + offset[0] * by, point[1] + offset[1] * by, point[2]]
    const a = shift(from, 1)
    const b = shift(to, 1)
    const [ax, ay] = project(a)
    const [bx, by] = project(b)
    // The label runs along the line, turned so that it never reads upside down.
    const slope = (Math.atan2(by - ay, bx - ax) * 180) / Math.PI
    const angle = slope > 90 ? slope - 180 : slope < -90 ? slope + 180 : slope
    const tick = (point: Point) => {
        const [px, py] = project(point)
        return `M${round(px - 4)} ${round(py + 4)}L${round(px + 4)} ${round(py - 4)}`
    }
    return (
        <g style={{ stroke: color('trace') }} strokeWidth="0.75" fill="none">
            <path d={path([shift(from, 0.25), shift(from, 1.25)], false)} />
            <path d={path([shift(to, 0.25), shift(to, 1.25)], false)} />
            <path d={path([a, b], false)} />
            <path d={`${tick(a)}${tick(b)}`} />
            <text
                x={round((ax + bx) / 2)}
                y={round((ay + by) / 2)}
                dy="-6"
                style={{ fill: color('label'), stroke: 'none' }}
                fontSize="10"
                textAnchor="middle"
                transform={`rotate(${round(angle)} ${round((ax + bx) / 2)} ${round((ay + by) / 2)})`}
            >
                {label}
            </text>
        </g>
    )
}

export function SitePlan({ className = '' }: { className?: string }) {
    // The ground's grid, a line every unit and a stronger one every four.
    const gridLines: { d: string; major: boolean }[] = []
    for (let line = -20; line <= 20; line++) {
        const major = line % 4 === 0
        gridLines.push({
            d: path(
                [
                    [line, -20, 0],
                    [line, 20, 0],
                ],
                false,
            ),
            major,
        })
        gridLines.push({
            d: path(
                [
                    [-20, line, 0],
                    [20, line, 0],
                ],
                false,
            ),
            major,
        })
    }

    // From the middle, a bus of three lines to each side, one line to each part. A line leaves the bus where its part
    // turns off, and the one that turns off first runs on the side it turns to, so no two lines cross.
    const traces = parts.map(({ at: [x, y], first, lane }): Point[] =>
        first === 'x'
            ? [
                  [0, lane * 0.3, 0],
                  [x, lane * 0.3, 0],
                  [x, y, 0],
              ]
            : [
                  [lane * 0.3, 0, 0],
                  [lane * 0.3, y, 0],
                  [x, y, 0],
              ],
    )

    const half = 3.7
    const byDepth = [...parts].sort((a, b) => a.at[0] + a.at[1] - (b.at[0] + b.at[1]))
    const [glowX, glowY] = project([0, 0, 0])

    return (
        <svg
            viewBox={`0 0 ${width} ${height}`}
            preserveAspectRatio="xMidYMid slice"
            role="img"
            aria-label="Mimar's mark as a building in the middle of an isometric plan, with routes, the database, migrations, tests, policies and pages around it."
            className={className}
            style={{ fontFamily: 'var(--font-mono)' }}
        >
            <defs>
                <radialGradient id="site-plan-fade" cx="50%" cy="52%" r="62%">
                    <stop offset="0.35" stopColor="#fff" />
                    <stop offset="1" stopColor="#000" />
                </radialGradient>
                <mask id="site-plan-mask">
                    <rect width={width} height={height} fill="url(#site-plan-fade)" />
                </mask>
                <radialGradient id="site-plan-glow">
                    <stop offset="0" style={{ stopColor: color('accent'), stopOpacity: color('glow') }} />
                    <stop offset="1" style={{ stopColor: color('accent'), stopOpacity: 0 }} />
                </radialGradient>
                <linearGradient id="site-plan-cylinder" x1="0" x2="1">
                    <stop offset="0" style={{ stopColor: color('cylinder-from') }} />
                    <stop offset="1" style={{ stopColor: color('cylinder-to') }} />
                </linearGradient>
            </defs>

            <g mask="url(#site-plan-mask)">
                <g fill="none" strokeWidth="1">
                    {gridLines.map(({ d, major }) => (
                        <path key={d} d={d} style={{ stroke: major ? color('grid-major') : color('grid') }} />
                    ))}
                </g>
                <ellipse cx={round(glowX)} cy={round(glowY)} rx="330" ry="190" fill="url(#site-plan-glow)" />
                {background.map(({ at: [x, y], size: [w, d, h] }) => (
                    <Box key={`${x} ${y}`} at={[x - w / 2, y - d / 2, 0]} size={[w, d, h]} />
                ))}

                {traces.map((points, index) => (
                    <g key={path(points, false)} fill="none">
                        <path d={path(points, false)} style={{ stroke: color('trace') }} strokeWidth="1" />
                        <path
                            d={path(points, false)}
                            className="site-plan-pulse"
                            strokeWidth="1.5"
                            strokeLinecap="round"
                            strokeDasharray={`28 ${length(points)}`}
                            style={
                                {
                                    stroke: color('accent'),
                                    '--trace': `${length(points) + 28}`,
                                    animationDuration: `${pulseTime(points)}s`,
                                    animationDelay: `${-pulseTime(points) * (index / parts.length)}s`,
                                } as React.CSSProperties
                            }
                        />
                    </g>
                ))}

                {byDepth
                    .filter(({ at }) => at[0] + at[1] < 0)
                    .map((part) => (
                        <Placed key={part.kind} part={part} />
                    ))}

                <Plinth x={0} y={0} size={half * 2 + 1} h={0.2} />
                <Plinth x={0} y={0} size={half * 2} h={plinthTop - 0.2} z={0.2} />
                <Lit
                    close
                    points={[
                        [-half, -half, plinthTop],
                        [half, -half, plinthTop],
                        [half, half, plinthTop],
                        [-half, half, plinthTop],
                    ]}
                />
                <Building />
                <Dimension from={[-half, half + 0.5, 0]} to={[half, half + 0.5, 0]} offset={[0, 1.1, 0]} label="7.40" />
                <Dimension from={[half + 0.5, -half, 0]} to={[half + 0.5, half, 0]} offset={[1.1, 0, 0]} label="7.40" />

                {byDepth
                    .filter(({ at }) => at[0] + at[1] >= 0)
                    .map((part) => (
                        <Placed key={part.kind} part={part} />
                    ))}

                {parts.map(({ kind, label, at: [x, y] }) => {
                    const [labelX, labelY] = project([x + (partSize * partScale) / 2, y + (partSize * partScale) / 2, 0])
                    return (
                        <text
                            key={kind}
                            x={round(labelX)}
                            y={round(labelY + 22)}
                            style={{ fill: color('label') }}
                            fontSize="10.5"
                            textAnchor="middle"
                        >
                            {label}
                        </text>
                    )
                })}
            </g>
        </svg>
    )
}
