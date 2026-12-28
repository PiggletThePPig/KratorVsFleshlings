/* ============================================================================
   CHARACTER_GEOMETRY.JS - Low-poly shape toolkit for characters & cosmetics
   ----------------------------------------------------------------------------
   Keeps the chunky flat-shaded look but takes the "raw primitive" edge off it:
     refine()   chips sharp edges and gives every facet its own slight tone
     merge()    glues several shapes into one mesh (detail without draw calls)
     loft()     bent, closed cones for hats, horns and tails
     cloth()    folded capes and cloaks
     surface()  finds the body surface so accessories sit ON it, not inside it
   Every geometry carries a vertex 'color' attribute: materials that use these
   shapes set vertexColors: true. Shapes never grow past the original size.
   Loaded before entities.js. Purely visual: nothing here affects collisions.
   ============================================================================ */
(function () {
    const SHARP = Math.cos(48 * Math.PI / 180); // only chip edges sharper than this
    const cache = new Map();

    function hash(a, b = 0, c = 0, d = 0) {
        let h = Math.imul(a | 0, 73856093) ^ Math.imul(b | 0, 19349663) ^ Math.imul(c | 0, 83492791) ^ Math.imul(d | 0, 2654435761);
        h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
        h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
        return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
    }

    // Triangle soup -> geometry. tris: [ax,ay,az,bx,...] uvs: [u,v,...] tones: one per triangle
    function build(pos, uvs, tones) {
        const g = new THREE.BufferGeometry();
        const col = new Float32Array(pos.length);
        for (let t = 0; t < tones.length; t++) {
            for (let k = 0; k < 9; k++) col[t * 9 + k] = tones[t];
        }
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
        g.setAttribute('color', new THREE.BufferAttribute(col, 3));
        g.computeVertexNormals();
        return g;
    }

    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const len = (a) => Math.sqrt(dot(a, a));
    const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
    const facetTone = (n, amt, seed) => 1 + (hash(Math.round(n[0] * 24), Math.round(n[1] * 24), Math.round(n[2] * 24), seed) - 0.5) * 2 * amt;

    // Facet tones only (curved shapes, textured boxes)
    function toneOnly(src, o) {
        const g = src.index ? src.toNonIndexed() : src;
        const p = Array.from(g.attributes.position.array);
        const uv = g.attributes.uv ? Array.from(g.attributes.uv.array) : new Array(p.length / 3 * 2).fill(0);
        const tones = [];
        for (let i = 0; i < p.length; i += 9) {
            const a = [p[i], p[i + 1], p[i + 2]], b = [p[i + 3], p[i + 4], p[i + 5]], c = [p[i + 6], p[i + 7], p[i + 8]];
            tones.push(facetTone(norm(cross(sub(b, a), sub(c, a))), o.tone, o.seed));
        }
        return build(p, uv, tones);
    }

    /* Chips the sharp edges of a closed convex-ish shape.
       o.bevel  chip width as a share of the thinnest side
       o.jag    pulls corners inwards at random (rough stone)
       o.tone   how much facets differ in brightness, o.edge how much chips catch the light */
    function chip(src, o) {
        const flat = src.index ? src.toNonIndexed() : src;
        const pa = flat.attributes.position.array, ua = flat.attributes.uv ? flat.attributes.uv.array : null;
        src.computeBoundingBox();
        const size = src.boundingBox.getSize(new THREE.Vector3());
        const mid = src.boundingBox.getCenter(new THREE.Vector3());
        const thin = Math.min(size.x, size.y, size.z);

        const verts = [], ids = new Map(), tris = [];
        const id = (i) => {
            const k = [0, 1, 2].map(j => Math.round(pa[i * 3 + j] * 1e4)).join('_');
            if (!ids.has(k)) {
                ids.set(k, verts.length);
                verts.push([pa[i * 3], pa[i * 3 + 1], pa[i * 3 + 2]]);
            }
            return ids.get(k);
        };
        for (let i = 0; i < pa.length / 3; i += 3) {
            const a = id(i), b = id(i + 1), c = id(i + 2);
            if (a === b || b === c || a === c) continue;
            tris.push({ v: [a, b, c], uv: ua ? [0, 1, 2].map(j => [ua[(i + j) * 2], ua[(i + j) * 2 + 1]]) : null });
        }
        if (o.jag) {
            verts.forEach((v, i) => {
                [mid.x, mid.y, mid.z].forEach((m, ax) => { v[ax] -= (v[ax] - m) * hash(i, ax, o.seed, 7) * o.jag; });
            });
        }
        tris.forEach(t => {
            const c = cross(sub(verts[t.v[1]], verts[t.v[0]]), sub(verts[t.v[2]], verts[t.v[0]]));
            t.area = len(c) / 2;
            t.n = norm(c);
        });

        // Neighbour lookup; an open or overlapping shape is left un-chipped
        const edge = new Map();
        for (let t = 0; t < tris.length; t++) {
            for (let e = 0; e < 3; e++) {
                const k = tris[t].v[e] + '_' + tris[t].v[(e + 1) % 3];
                if (edge.has(k)) return null;
                edge.set(k, t);
            }
        }
        for (const k of edge.keys()) {
            const s = k.split('_');
            if (!edge.has(s[1] + '_' + s[0])) return null;
        }

        // Group flat neighbours into faces and walk each face's outline
        const faceOf = new Array(tris.length).fill(-1), faces = [];
        for (let t = 0; t < tris.length; t++) {
            if (faceOf[t] >= 0) continue;
            const f = { tris: [t], n: tris[t].n, area: 0, per: 0 };
            faceOf[t] = faces.length;
            for (let q = 0; q < f.tris.length; q++) {
                const v = tris[f.tris[q]].v;
                for (let e = 0; e < 3; e++) {
                    const u = edge.get(v[(e + 1) % 3] + '_' + v[e]);
                    if (faceOf[u] < 0 && dot(tris[u].n, f.n) > 0.9995) { faceOf[u] = faces.length; f.tris.push(u); }
                }
            }
            faces.push(f);
        }
        let w = thin * o.bevel;
        for (let i = 0; i < faces.length; i++) {
            const f = faces[i], next = new Map();
            f.tris.forEach(t => {
                f.area += tris[t].area;
                const v = tris[t].v;
                for (let e = 0; e < 3; e++) {
                    const a = v[e], b = v[(e + 1) % 3];
                    if (faceOf[edge.get(b + '_' + a)] !== i) {
                        next.set(a, b);
                        f.per += len(sub(verts[b], verts[a]));
                    }
                }
            });
            const start = next.keys().next().value;
            f.loop = [start];
            for (let v = next.get(start); v !== start && f.loop.length <= next.size; v = next.get(v)) f.loop.push(v);
            if (f.loop.length !== next.size) return null;
            w = Math.min(w, 0.42 * (2 * f.area / f.per));
        }
        if (!(w > 0)) return null;

        const pos = [], uvs = [], tones = [];
        const tri = (a, b, c, tone, uvOf) => {
            if (len(cross(sub(b, a), sub(c, a))) < 1e-9) return;
            pos.push(...a, ...b, ...c);
            [a, b, c].forEach(p => uvs.push(...uvOf(p)));
            tones.push(tone);
        };
        faces.forEach((f, i) => {
            // Texture coordinates follow the face plane so patterned skins still line up
            const t0 = tris[f.tris[0]], A = verts[t0.v[0]], e1 = sub(verts[t0.v[1]], A), e2 = sub(verts[t0.v[2]], A);
            const d11 = dot(e1, e1), d12 = dot(e1, e2), d22 = dot(e2, e2), den = d11 * d22 - d12 * d12 || 1;
            f.uv = (p) => {
                if (!t0.uv) return [0, 0];
                const q = sub(p, A), a = dot(q, e1), b = dot(q, e2);
                const s = (d22 * a - d12 * b) / den, t = (d11 * b - d12 * a) / den;
                return [0, 1].map(k => t0.uv[0][k] + (t0.uv[1][k] - t0.uv[0][k]) * s + (t0.uv[2][k] - t0.uv[0][k]) * t);
            };
            f.at = new Map();
            const L = f.loop, N = L.length;
            const chipAt = (a, b) => dot(f.n, faces[faceOf[edge.get(b + '_' + a)]].n) < SHARP ? w : 0;
            for (let k = 0; k < N; k++) {
                const p = L[(k + N - 1) % N], v = L[k], q = L[(k + 1) % N];
                const d1 = norm(sub(verts[v], verts[p])), d2 = norm(sub(verts[q], verts[v]));
                const in1 = cross(f.n, d1), s = dot(in1, d2), w1 = chipAt(p, v), w2 = chipAt(v, q);
                f.at.set(v, verts[v].map((c, j) => Math.abs(s) < 0.06 ? c + in1[j] * w1 : c + d2[j] * w1 / s - d1[j] * w2 / s));
            }
            const tone = facetTone(f.n, o.tone, o.seed);
            for (let k = 1; k < N - 1; k++) tri(f.at.get(L[0]), f.at.get(L[k]), f.at.get(L[k + 1]), tone, f.uv);
        });
        // Bridge the chipped edges, then close the corners
        const around = verts.map(() => new Map());
        faces.forEach((f, i) => {
            for (let k = 0; k < f.loop.length; k++) {
                const a = f.loop[k], b = f.loop[(k + 1) % f.loop.length], j = faceOf[edge.get(b + '_' + a)], h = faces[j];
                around[a].set(j, i);
                if (i > j) continue;
                const tone = 1 + o.edge + (hash(a, b, o.seed) - 0.5) * o.tone;
                tri(f.at.get(b), f.at.get(a), h.at.get(a), tone, f.uv);
                tri(f.at.get(b), h.at.get(a), h.at.get(b), tone, f.uv);
            }
        });
        around.forEach((m, v) => {
            if (m.size < 3) return;
            const first = m.keys().next().value, ring = [first];
            for (let f = m.get(first); f !== first && ring.length <= m.size; f = m.get(f)) ring.push(f);
            const pts = ring.map(f => faces[f].at.get(v));
            const mean = ring.reduce((s, f) => s.map((c, k) => c + faces[f].n[k]), [0, 0, 0]);
            for (let k = 1; k < pts.length - 1; k++) {
                const flip = dot(cross(sub(pts[k], pts[0]), sub(pts[k + 1], pts[0])), mean) < 0;
                tri(pts[0], flip ? pts[k + 1] : pts[k], flip ? pts[k] : pts[k + 1], 1 + o.edge * 1.2, faces[ring[0]].uv);
            }
        });
        return build(pos, uvs, tones);
    }

    const DEFAULTS = { bevel: 0.1, jag: 0, tone: 0.035, edge: 0.07, seed: 0, grad: 0 };

    // Main entry: any three.js primitive -> chipped, toned version (shared between characters)
    function refine(src, opts = {}) {
        const o = Object.assign({}, DEFAULTS, opts);
        const key = src.parameters ? src.type + JSON.stringify(src.parameters) + JSON.stringify(o) : null;
        if (key && cache.has(key)) return cache.get(key);
        let g = o.bevel > 0 ? chip(src, o) : null;
        if (!g) g = toneOnly(src, o);
        if (o.grad) shade(g, o.grad);
        if (key) cache.set(key, g);
        return g;
    }

    // Slightly darker towards the bottom, as if standing in its own shade
    function shade(g, amt) {
        g.computeBoundingBox();
        const y0 = g.boundingBox.min.y, h = g.boundingBox.max.y - y0 || 1;
        const p = g.attributes.position, c = g.attributes.color;
        for (let i = 0; i < p.count; i++) {
            const k = 1 - amt * (1 - (p.getY(i) - y0) / h);
            c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k);
        }
        return g;
    }

    // Glue shapes into one. Each part: [geometry, [x,y,z], [rx,ry,rz], scale|[x,y,z], tint (number or hex)]
    function merge(parts) {
        const pos = [], uv = [], col = [], m = new THREE.Matrix4(), v = new THREE.Vector3(), c = new THREE.Color();
        parts.forEach(([g0, t = [0, 0, 0], r = [0, 0, 0], s = 1, tint = 1]) => {
            const g = g0.attributes.color && !g0.index ? g0 : refine(g0);
            const sc = Array.isArray(s) ? s : [s, s, s];
            m.compose(new THREE.Vector3(...t), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...sc));
            if (typeof tint === 'string') c.set(tint); else c.setRGB(tint, tint, tint);
            const mirrored = sc[0] * sc[1] * sc[2] < 0;
            const P = g.attributes.position, U = g.attributes.uv, C = g.attributes.color;
            for (let i = 0; i < P.count; i++) {
                const k = mirrored ? i - (i % 3) + [0, 2, 1][i % 3] : i;
                v.fromBufferAttribute(P, k).applyMatrix4(m);
                pos.push(v.x, v.y, v.z);
                uv.push(U.getX(k), U.getY(k));
                col.push(C.getX(k) * c.r, C.getY(k) * c.g, C.getZ(k) * c.b);
            }
        });
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        g.computeVertexNormals();
        return g;
    }

    // Same result every time -> build once and share
    function once(key, fn) {
        if (!cache.has(key)) cache.set(key, fn());
        return cache.get(key);
    }

    // Closed tube along a bent spine. spine: [[x, y, z, radius], ...]; radius 0 makes a point
    function loft(spine, seg = 8, opts = {}) {
        const o = Object.assign({}, DEFAULTS, opts);
        const S = spine.map(p => new THREE.Vector3(p[0], p[1], p[2]));
        const rings = S.map((c, i) => {
            const dir = new THREE.Vector3().subVectors(S[Math.min(S.length - 1, i + 1)], S[Math.max(0, i - 1)]).normalize();
            if (i === 0 && o.flatBase) dir.set(0, 1, 0);
            const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
            const ring = [];
            for (let k = 0; k < seg; k++) {
                const a = (k / seg) * Math.PI * 2;
                const v = new THREE.Vector3(Math.cos(a) * spine[i][3], 0, -Math.sin(a) * spine[i][3] * (o.flatten || 1)).applyQuaternion(q).add(c);
                ring.push([v.x, v.y, v.z]);
            }
            return ring;
        });
        const pos = [], uvs = [], tones = [];
        const tri = (a, b, c, tone) => {
            if (len(cross(sub(b, a), sub(c, a))) < 1e-9) return;
            pos.push(...a, ...b, ...c); uvs.push(0, 0, 1, 0, 0, 1); tones.push(tone);
        };
        for (let i = 0; i < rings.length - 1; i++) {
            for (let k = 0; k < seg; k++) {
                const n = (k + 1) % seg, tone = 1 + (hash(i, k, seg, o.seed) - 0.5) * 2 * o.tone;
                tri(rings[i][k], rings[i][n], rings[i + 1][n], tone);
                tri(rings[i][k], rings[i + 1][n], rings[i + 1][k], tone);
            }
        }
        const cap = (ring, up) => {
            for (let k = 1; k < seg - 1; k++) tri(ring[0], ring[up ? k : k + 1], ring[up ? k + 1 : k], 0.92);
        };
        cap(rings[0], false);
        cap(rings[rings.length - 1], true);
        return build(pos, uvs, tones);
    }

    // Hanging sheet (top edge at y = 0) with folds that deepen and a width that flares towards the hem
    function cloth(w, h, opts = {}) {
        const o = Object.assign({ cols: 8, rows: 5, flare: 0.18, fold: 0.05, belly: 0.05, wrap: 0, dir: 1, tone: 0.03, seed: 3, from: 0, lift: 0 }, opts);
        const at = (c, r) => {
            const u = c / o.cols - 0.5, v = r / o.rows;
            return [
                u * w * (1 + o.flare * v),
                -h * v - (r === o.rows ? Math.abs(Math.sin(c * 2.1)) * h * 0.02 : 0),
                o.dir * (h * ((c % 2 ? 1 : -1) * o.fold * v * 0.5 + Math.sin(v * Math.PI) * o.belly - o.wrap * u * u * 4) + o.lift)
            ];
        };
        const pos = [], uvs = [], tones = [];
        for (let r = o.from; r < o.rows; r++) {
            for (let c = 0; c < o.cols; c++) {
                const q = [at(c, r), at(c + 1, r), at(c + 1, r + 1), at(c, r + 1)];
                const tone = (c % 2 ? 1.05 : 0.92) + (hash(c, r, o.seed) - 0.5) * o.tone;
                [[0, 3, 2], [0, 2, 1]].forEach(t => {
                    t.forEach(k => {
                        pos.push(...q[k]);
                        uvs.push((c + (k === 1 || k === 2 ? 1 : 0)) / o.cols, 1 - (r + (k > 1 ? 1 : 0)) / o.rows);
                    });
                    tones.push(tone);
                });
            }
        }
        return build(pos, uvs, tones);
    }

    /* Where is the body? Returns fn(x, y) -> z of the outermost visible surface, seen from the
       front (dir = -1) or the back (dir = +1), in the local space of `frame`. null = nothing there.
       axis 'y' looks down from above instead: fn(x, z) -> y.
       roots: groups to measure (children of frame, or frame itself); skip: objects to ignore. */
    function surface(frame, roots, dir, skip = [], axis = 'z') {
        const list = [], v = new THREE.Vector3();
        const walk = (obj, mtx) => {
            if (!obj.visible || skip.includes(obj) || obj.userData.loose) return;
            obj.updateMatrix();
            const m = obj === frame ? mtx : new THREE.Matrix4().multiplyMatrices(mtx, obj.matrix);
            if (obj.isMesh && !(obj.material.transparent && obj.material.opacity < 1)) {
                const P = obj.geometry.attributes.position, idx = obj.geometry.index, pts = [];
                const n = idx ? idx.count : P.count;
                for (let i = 0; i < n; i++) {
                    v.fromBufferAttribute(P, idx ? idx.getX(i) : i).applyMatrix4(m);
                    if (axis === 'y') pts.push(v.x, v.z, v.y); else pts.push(v.x, v.y, v.z);
                }
                list.push(pts);
            }
            obj.children.forEach(ch => walk(ch, m));
        };
        roots.forEach(r => walk(r, new THREE.Matrix4()));
        return (x, y) => {
            let best = null;
            list.forEach(p => {
                for (let i = 0; i < p.length; i += 9) {
                    const x1 = p[i] - x, y1 = p[i + 1] - y, x2 = p[i + 3] - x, y2 = p[i + 4] - y, x3 = p[i + 6] - x, y3 = p[i + 7] - y;
                    const a = x2 * y3 - x3 * y2, b = x3 * y1 - x1 * y3, c = x1 * y2 - x2 * y1;
                    if ((a < 0 || b < 0 || c < 0) && (a > 0 || b > 0 || c > 0)) continue;
                    const s = a + b + c;
                    if (Math.abs(s) < 1e-10) continue;
                    const z = (a * p[i + 2] + b * p[i + 5] + c * p[i + 8]) / s;
                    if (best === null || z * dir > best * dir) best = z;
                }
            });
            return best;
        };
    }

    /* Strip of cloth laid onto a body: sashes, lapels, collars, painted numbers, cracks.
       path: [[x, y, width], ...] seen from the front/back; probe: from surface() */
    function drape(probe, dir, path, opts = {}) {
        const o = Object.assign({ lift: 0.02, thick: 0.05, cols: 2, step: 0.12, tone: 0.025, seed: 1 }, opts);
        const rows = [];
        let last = null;
        for (let i = 0; i < path.length - 1; i++) {
            const [x0, y0, w0] = path[i], [x1, y1, w1] = path[i + 1];
            const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / o.step));
            for (let k = i ? 1 : 0; k <= n; k++) {
                const t = k / n;
                rows.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, w0 + (w1 - w0) * t, i]);
            }
        }
        const dirAt = (i) => {
            const a = path[i], b = path[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
            return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
        };
        const grid = rows.map(([x, y, w, i]) => {
            const d = dirAt(i), row = [];
            for (let c = 0; c <= o.cols; c++) {
                const u = (c / o.cols - 0.5) * w, px = x + d[0] * u, py = y + d[1] * u;
                let z = probe(px, py);
                if (z === null) z = last === null ? probe(x, y) : last;
                if (z === null) z = 0;
                last = z;
                row.push([px, py, z + dir * o.lift]);
            }
            return row;
        });
        const pos = [], uvs = [], tones = [];
        const quad = (a, b, c, d, uv, tone, want) => {
            const n = cross(sub(b, a), sub(c, a)), m = len(n) > 1e-9 ? n : cross(sub(c, a), sub(d, a));
            const f = dot(m, want) < 0;
            [f ? [0, 2, 1] : [0, 1, 2], f ? [0, 3, 2] : [0, 2, 3]].forEach(t => {
                const q = [a, b, c, d];
                if (len(cross(sub(q[t[1]], q[t[0]]), sub(q[t[2]], q[t[0]]))) < 1e-10) return;
                t.forEach(k => { pos.push(...q[k]); uvs.push(...uv[k]); });
                tones.push(tone);
            });
        };
        const back = (q) => [q[0], q[1], q[2] - dir * o.thick], R = grid.length - 1, Z = [[0, 0], [0, 0], [0, 0], [0, 0]];
        for (let r = 0; r < R; r++) {
            for (let c = 0; c < o.cols; c++) {
                const u0 = c / o.cols, u1 = (c + 1) / o.cols, v0 = 1 - r / R, v1 = 1 - (r + 1) / R;
                const U = (u) => o.flipU ? 1 - u : u;
                quad(grid[r][c], grid[r][c + 1], grid[r + 1][c + 1], grid[r + 1][c], [[U(u0), v0], [U(u1), v0], [U(u1), v1], [U(u0), v1]],
                    1 + (hash(r, c, o.seed) - 0.5) * 2 * o.tone, [0, 0, dir]);
            }
            if (!o.flat) {
                [[0, -1], [o.cols, 1]].forEach(([c, sgn]) => {
                    const a = grid[r][c], b = grid[r + 1][c], inner = grid[r][c ? c - 1 : 1];
                    quad(a, b, back(b), back(a), Z, 0.86, sub(a, inner));
                });
            }
        }
        if (!o.flat) {
            for (let c = 0; c < o.cols; c++) {
                quad(grid[0][c], grid[0][c + 1], back(grid[0][c + 1]), back(grid[0][c]), Z, 1.05, sub(grid[0][c], grid[1][c]));
                quad(grid[R][c], grid[R][c + 1], back(grid[R][c + 1]), back(grid[R][c]), Z, 0.82, sub(grid[R][c], grid[R - 1][c]));
            }
        }
        return build(pos, uvs, tones);
    }

    // Outermost surface over several sample points
    function reach(probe, pts, dir, fallback) {
        const zs = pts.map(p => probe(p[0], p[1])).filter(z => z !== null).map(z => z * dir);
        return zs.length ? Math.max(...zs) * dir : fallback;
    }

    window.KVFGeo = { refine, merge, once, loft, cloth, drape, shade, surface, reach, hash };
})();
