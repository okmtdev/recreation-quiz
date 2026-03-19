/**
 * Communication layer using BroadcastChannel API.
 * All tabs on the same origin can communicate through this channel.
 */
class GameComm {
  constructor(role) {
    this.role = role; // 'admin' or 'player'
    this.channel = new BroadcastChannel('recreation-quiz-game');
    this.listeners = {};
    this.channel.onmessage = (event) => {
      const { type, data } = event.data;
      if (this.listeners[type]) {
        this.listeners[type].forEach(cb => cb(data));
      }
    };
  }

  on(type, callback) {
    if (!this.listeners[type]) {
      this.listeners[type] = [];
    }
    this.listeners[type].push(callback);
  }

  off(type, callback) {
    if (this.listeners[type]) {
      this.listeners[type] = this.listeners[type].filter(cb => cb !== callback);
    }
  }

  send(type, data = {}) {
    this.channel.postMessage({ type, data });
  }

  destroy() {
    this.channel.close();
  }
}
