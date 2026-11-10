
// export class Texture() {
//     texture;
// }

import type Image from "../Image";

export class TextureArrayWrapper {
    public texture: GPUTexture;
    public width: number;
    public height: number;
    public size: number;

    public constructor(device: GPUDevice, width: number, height: number, size?: number ) {
        this.width = width;
        this.height = height;
        this.size = size ?? 1;
        this.texture = device.createTexture({
            size: [this.width, this.height, this.size],
            format: 'rgba8unorm',
            usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
            dimension: '2d',
        });
    }

    public resize(device: GPUDevice, newSize: number) {
        this.size = newSize < 1 ? 1 : newSize;
        this._lastIndex = 0;
        this.texture = device.createTexture({
            size: [this.width, this.height, this.size],
            format: 'rgba8unorm',
            usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
            dimension: '2d',
        });
    }

    public add(device: GPUDevice, image: Image) {
        device.queue.writeTexture(
            { texture:this.texture, origin: [0, 0, this._lastIndex] },
            image.imageData.data,
            { bytesPerRow: this.width * 4, rowsPerImage: this.height },
            [this.width, this.height, 1],
        );
        this._lastIndex++;
    }

    private _lastIndex: number = 0;
}