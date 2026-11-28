import { AppController } from './app.controller.js';
import { env } from './shared/environment/env.js';

describe('AppController', () => {
  afterEach(() => {
    env.DEPLOY_COLOR = undefined;
  });

  it('reports the api as healthy', () => {
    expect(new AppController().check()).toEqual({ status: 'ok' });
  });

  it('reports the deploy color serving the request', () => {
    env.DEPLOY_COLOR = 'green';

    expect(new AppController().check()).toEqual({
      status: 'ok',
      image: 'green',
    });
  });
});
