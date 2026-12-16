import path from "node:path";
import { getBearerToken, validateJWT } from "../auth";
import { respondWithJSON } from "./json";
import { getVideo, updateVideo } from "../db/videos";
import type { ApiConfig } from "../config";
import type { BunRequest } from "bun";
import {
  BadRequestError,
  NotFoundError,
  UserForbiddenError,
} from "./errors";

const MAX_UPLOAD_SIZE = 10 << 20;

export async function handlerUploadThumbnail(cfg: ApiConfig, req: BunRequest) {
  const { videoId } = req.params as { videoId?: string };

  if (!videoId) {
    throw new BadRequestError("Invalid video ID");
  }

  const token = getBearerToken(req.headers);
  const userID = validateJWT(token, cfg.jwtSecret);

  // Parse the form data
  const formData = await req.formData();
  const file = formData.get("thumbnail");

  if (!(file instanceof File)) {
    throw new BadRequestError("Expected a thumbnail file");
  }

  if (file.size > MAX_UPLOAD_SIZE) {
    throw new BadRequestError("Thumbnail exceeds 10 MiB");
  }

  // Get the video metadata
  const video = getVideo(cfg.db, videoId);

  if (!video) {
    throw new NotFoundError("Couldn't find video");
  }

  // Verify video ownership
  if (video.userID !== userID) {
    throw new UserForbiddenError("You don't own this video");
  }

  // Determine the file extension
  const extensions: Record<string, string> = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/webp": "webp",
    "image/gif": "gif",
  };

  const extension = extensions[file.type];

  if (!extension) {
    throw new BadRequestError("Unsupported image type");
  }

  // Generate the file path
  const fileName = `${videoId}.${extension}`;
  const filePath = path.join(cfg.assetsRoot, fileName);

  // Save the image to the file system
  const data = await file.arrayBuffer();
  await Bun.write(filePath, data);

  // Generate the thumbnail URL
  video.thumbnailURL = `http://localhost:${cfg.port}/assets/${fileName}`;

  // Update the video metadata in the database
  updateVideo(cfg.db, video);

  return respondWithJSON(200, video);
}