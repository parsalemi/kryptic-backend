import { Request, Response, NextFunction } from 'express';
import { ValidationChain, validationResult } from 'express-validator';
import { sendError } from '../utils/api-error.js';

export class ValidationMiddleware {
  validate(chains: ValidationChain[]) {
    return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      await Promise.all(chains.map((chain) => chain.run(req)));

      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        sendError(res, 400, 'VALIDATION_ERROR', 'Invalid request data');
        return;
      }

      next();
    };
  }
}

export const validationMiddleware = new ValidationMiddleware();
