import { Request, Response, NextFunction } from 'express';
import { ValidationChain, validationResult } from 'express-validator';

export class ValidationMiddleware {
  /**
   * Run express-validator chains and respond 400 if any fail.
   */
  validate(chains: ValidationChain[]) {
    return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      await Promise.all(chains.map((chain) => chain.run(req)));

      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({ errors: errors.array() });
        return;
      }

      next();
    };
  }
}

export const validationMiddleware = new ValidationMiddleware();
