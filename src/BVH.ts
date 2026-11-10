import type Mesh from "./MeshData";
import type { Vertex } from "./MeshData";
import { vec3 } from "gl-matrix";

const BINS = 8;

export interface Triangle{
    v0: Vertex,
    v1: Vertex,
    v2: Vertex,
    centroid: vec3
}

export interface Bin{
    bounds: AABB,
    triCount: number,
}

export class AABB {
    min: vec3 = vec3.fromValues(Infinity, Infinity, Infinity);
    max: vec3 = vec3.fromValues(-Infinity, -Infinity, -Infinity);

    grow(p: vec3): void {
        vec3.min(this.min, p, this.min);
        vec3.max(this.max, p, this.max);
    }
    area(): number {
        const e = vec3.sub(vec3.create(), this.max, this.min);
        return e[0] * e[1] + e[1] * e[2] + e[2] * e[0]; 
    }
}

export interface BVHNode {
    boundingBox: AABB,
    leftChild: number,
    rightChild: number,
    firstTriangleInd: number,
    triangleCount: number,
}

function getTriangle(mesh: Mesh, ind: number) : Triangle {
    const v0 = mesh.vertices[mesh.indices[ind * 3]];
    const v1 = mesh.vertices[mesh.indices[ind * 3 + 1]];
    const v2 = mesh.vertices[mesh.indices[ind * 3 + 2]];

    const centroid = vec3.create();

    vec3.add(centroid, v2.position, vec3.add(centroid, v0.position, v1.position));
    vec3.scale(centroid, centroid, 0.3333);
    return {
        v0,
        v1,
        v2,
        centroid
    }
}

export default class BVH {
    mesh: Mesh;

    constructor(mesh: Mesh) {
        this.mesh = mesh;
        
        for (let i = 0; i < mesh.length; i++) {
            this.trianglesInds.push(i);
        }

        this.BVHNodes[this.rootNodeInd] = {
            boundingBox: new AABB,
            leftChild: -1,
            rightChild: -1,
            firstTriangleInd: 0,
            triangleCount: mesh.length
        }

        this.udpateNodeBounds(this.rootNodeInd);
        this.subdivide(this.rootNodeInd);
    }

    udpateNodeBounds(nodeInd: number): void {
        const node = this.BVHNodes[nodeInd];
        vec3.set(node.boundingBox.min, Infinity, Infinity, Infinity);
        vec3.set(node.boundingBox.max, -Infinity, -Infinity, -Infinity);
        for(let first = node.firstTriangleInd, i = 0; i < node.triangleCount; i++) {
            const leafTri = getTriangle(this.mesh, this.trianglesInds[first + i]);
            vec3.min(node.boundingBox.min, node.boundingBox.min, leafTri.v0.position);
            vec3.min(node.boundingBox.min, node.boundingBox.min, leafTri.v1.position);
            vec3.min(node.boundingBox.min, node.boundingBox.min, leafTri.v2.position);
            vec3.max(node.boundingBox.max, node.boundingBox.max, leafTri.v0.position);
            vec3.max(node.boundingBox.max, node.boundingBox.max, leafTri.v1.position);
            vec3.max(node.boundingBox.max, node.boundingBox.max, leafTri.v2.position);
        }
    }

    evaluateSAH(node: BVHNode, axis: number, pos: number) {
        // determine triangle counts and bounds for this split candidate
        const leftBox = new AABB(), rightBox = new AABB();
        let leftCount = 0, rightCount = 0;
        for(let i = 0; i < node.triangleCount; i++)
        {
            const tri = getTriangle(this.mesh, this.trianglesInds[node.firstTriangleInd + i])
            if (tri.centroid[axis] < pos)
            {
                leftCount++;
                leftBox.grow(tri.v0.position);
                leftBox.grow(tri.v1.position);
                leftBox.grow(tri.v2.position);
            }
            else
            {
                rightCount++;
                rightBox.grow(tri.v0.position);
                rightBox.grow(tri.v1.position);
                rightBox.grow(tri.v2.position);
            }
        }
        const cost = leftCount * leftBox.area() + rightCount * rightBox.area();
        return cost > 0 ? cost : Infinity;
    }

    findBestSplitPlane(node: BVHNode): {bestCost: number, axis: number, splitPos: number } {
        let bestCost = Infinity;
        let axis = 0, splitPos = 0;
        for (let a = 0; a < 3; a++) {
            let boundsMin = Infinity
            let boundsMax = -Infinity;
            for (let i = 0; i < node.triangleCount; i++)
            {
                const tri = getTriangle(this.mesh, this.trianglesInds[node.firstTriangleInd + i]);
                boundsMin = Math.min(boundsMin, tri.centroid[a]);
                boundsMax = Math.max(boundsMax, tri.centroid[a]);
            }
            if (boundsMin == boundsMax) continue;

            const bins: Bin[] = [];
            for (let i = 0; i < BINS; i++) {
                bins.push({ bounds: new AABB(), triCount: 0 });
            }

            let scale = BINS / (boundsMax - boundsMin);

            for (let i = 0; i < node.triangleCount; i++)
            {
                const tri = getTriangle(this.mesh, this.trianglesInds[node.firstTriangleInd + i]);
                const binIndex = Math.min(BINS - 1, Math.floor((tri.centroid[a] - boundsMin) * scale));
                bins[binIndex].triCount++;
                bins[binIndex].bounds.grow(tri.v0.position);
                bins[binIndex].bounds.grow(tri.v1.position);
                bins[binIndex].bounds.grow(tri.v2.position);
            }

            const leftArea = [], rightArea = [];
            const leftCounts = [], rightCounts = [];
            const leftBounds = new AABB();
            const rightBounds = new AABB();
            let leftSum = 0;
            let rightSum = 0;

            for(let i = 0; i < BINS - 1; i++) {
                leftSum += bins[i].triCount;
                leftCounts[i] = leftSum;
                leftBounds.grow(bins[i].bounds.min);
                leftBounds.grow(bins[i].bounds.max);
                leftArea[i] = leftBounds.area();
                rightSum += bins[BINS - 1 - i].triCount;
                rightCounts[BINS - 2 - i] = rightSum;
                rightBounds.grow(bins[BINS - 1 - i].bounds.min);
                rightBounds.grow(bins[BINS - 1 - i].bounds.max);
                rightArea[BINS - 2 - i] = rightBounds.area();
            }

            scale = (boundsMax - boundsMin) / BINS;

            for (let i = 0; i < BINS - 1; i++) {
                const cost = leftCounts[i] * leftArea[i] + rightCounts[i] * rightArea[i];

                if (cost < bestCost) {
                    bestCost = cost;
                    axis = a;
                    splitPos = boundsMin + scale * (i + 1);
                }
            }
        }
        return  { bestCost, axis, splitPos };
    }

    calculateNodeCost(node: BVHNode): number {
        const area = node.boundingBox.area();
        return node.triangleCount * area;
    }

    subdivide(nodeInd: number): void {
        const node = this.BVHNodes[nodeInd];

        const { axis, splitPos, bestCost } = this.findBestSplitPlane(node);

        const nosplitCost = this.calculateNodeCost(node);
        if (bestCost >= nosplitCost ) return;

        let i = node.firstTriangleInd;
        let j = i + node.triangleCount - 1;

        while(i < j) {
            const tri = getTriangle(this.mesh, this.trianglesInds[i]);
            if (tri.centroid[axis] < splitPos) {
                i++;
            }
            else {
                const tri = this.trianglesInds[i];
                this.trianglesInds[i] = this.trianglesInds[j];
                this.trianglesInds[j] = tri;
                j--;
            }
        }

        const leftCount = i - node.firstTriangleInd;
        if (leftCount == 0 || leftCount == node.triangleCount) return;

        const leftChildInd = this.nodesUsed++;
        const rightChildInd = this.nodesUsed++;

        node.leftChild = leftChildInd;
        node.rightChild = rightChildInd;

        this.BVHNodes[leftChildInd] = {
            firstTriangleInd: node.firstTriangleInd,
            triangleCount: leftCount,
            leftChild: -1,
            rightChild: -1,
            boundingBox: new AABB,
        }
        this.BVHNodes[rightChildInd] = {
            firstTriangleInd: i,
            triangleCount: node.triangleCount - leftCount,
            leftChild: -1,
            rightChild: -1,
            boundingBox: new AABB,
        }
        node.triangleCount = 0;
        node.firstTriangleInd = -1;

        this.udpateNodeBounds(leftChildInd);
        this.udpateNodeBounds(rightChildInd);

        this.subdivide(leftChildInd);
        this.subdivide(rightChildInd);
    }

    get size(): number { 
        let size = 0;
        this.BVHNodes.forEach((node: BVHNode) => {
            size += 9 + node.triangleCount;
        });

        return size;
    }

    BVHNodes: BVHNode[] = [];
    rootNodeInd: number = 0;
    nodesUsed: number = 1;
    trianglesInds: number[] = [];
}