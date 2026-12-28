import {
    DeleteObjectCommand,
    GetObjectCommand,
    PutObjectCommand,
    S3Client,
    GetBucketWebsiteCommand,
    PutBucketWebsiteCommand,
} from '@aws-sdk/client-s3';
import { Config } from '../config.js';

export class S3Service {
    public constructor(private readonly client: S3Client) {}

    public static async createNewConnection() {
        Config.initialize();
        const client = new S3Client({
            endpoint: Config.s3Endpoint,
            region: Config.s3Region,
            credentials: {
                accessKeyId: Config.s3AccessKeyId,
                secretAccessKey: Config.s3SecretAccessKey,
            },
            forcePathStyle: true,
        });
        console.log(
            `S3 client configured with endpoint ${Config.s3Endpoint}, region ${Config.s3Region} and bucket ${Config.s3Bucket}`
        );

        const service = new S3Service(client);
        await service.ensureBucketWebsite();
        return service;
    }

    private async ensureBucketWebsite() {
        const command = new GetBucketWebsiteCommand({
            Bucket: Config.s3Bucket,
        });
        const response = await this.client.send(command);
        if (response.IndexDocument) {
            console.log('S3 bucket is already configured as website');
        } else {
            console.log('S3 bucket is not configured as website, configuring');
            const putCommand = new PutBucketWebsiteCommand({
                Bucket: Config.s3Bucket,
                WebsiteConfiguration: {
                    ErrorDocument: {
                        Key: 'error.html',
                    },
                    IndexDocument: {
                        Suffix: 'index.html',
                    },
                },
            });
            await this.client.send(putCommand);
            console.log('S3 bucket successfully configured as website');
        }
    }

    public async uploadFile(key: string, file: Uint8Array) {
        const command = new PutObjectCommand({
            Bucket: Config.s3Bucket,
            Key: key,
            Body: file,
        });
        await this.client.send(command);
    }

    public async getFile(key: string) {
        const command = new GetObjectCommand({
            Bucket: Config.s3Bucket,
            Key: key,
        });
        const response = await this.client.send(command);
        return response.Body;
    }

    static getFileUrl(key: string) {
        return `${Config.s3PublicUrl}/${key}`;
    }

    public async deleteFile(key: string) {
        const command = new DeleteObjectCommand({
            Bucket: Config.s3Bucket,
            Key: key,
        });
        await this.client.send(command);
    }
}
