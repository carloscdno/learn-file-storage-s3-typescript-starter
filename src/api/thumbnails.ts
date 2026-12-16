import { Buffer } from "node:buffer";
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
  console.log("=== BASE64 THUMBNAIL HANDLER ===");

  const { videoId } = req.params as { videoId?: string };

  if (!videoId) {
    throw new BadRequestError("Invalid video ID");
  }

  const token = getBearerToken(req.headers);
  const userID = validateJWT(token, cfg.jwtSecret);

  const formData = await req.formData();
  const file = formData.get("thumbnail");

  if (!(file instanceof File)) {
    throw new BadRequestError("Expected a thumbnail file");
  }

  if (file.size > MAX_UPLOAD_SIZE) {
    throw new BadRequestError("Thumbnail exceeds 10 MiB");
  }

  const video = getVideo(cfg.db, videoId);

  if (!video) {
    throw new NotFoundError("Couldn't find video");
  }

  if (video.userID !== userID) {
    throw new UserForbiddenError("You don't own this video");
  }

  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  const base64 = buffer.toString("base64");

  const thumbnailURL = `data:${file.type};base64,${base64}`;

  video.thumbnailURL = thumbnailURL;

  updateVideo(cfg.db, video);

  const updatedVideo = getVideo(cfg.db, videoId);

  if (!updatedVideo) {
    throw new NotFoundError("Video not found after update");
  }

  if (updatedVideo.thumbnailURL !== thumbnailURL) {
    throw new Error("Thumbnail was not saved correctly");
  }

  return respondWithJSON(200, updatedVideo);
}
