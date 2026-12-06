import { Request, Response, NextFunction } from 'express';
import { MediaService } from '../services/media.service.js';

export class MediaController {
  private readonly mediaService: MediaService;

  constructor() {
    this.mediaService = new MediaService();
  }

  /**
   * POST /media/key
   * Generate a media encryption key + IV for client-side file encryption.
   */
  async generateKey(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const bundle = this.mediaService.generateMediaKeyBundle();
      res.status(200).json(bundle);
    } catch (error) {
      next(error);
    }
  }
}

export const mediaController = new MediaController();
