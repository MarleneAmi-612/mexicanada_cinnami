declare global {
  namespace Express {
    interface Request {
      user?: { id: string; email: string; name: string };
      workspace?: { id: string; role: 'owner' | 'admin' | 'member' };
    }
  }
}
export {};
