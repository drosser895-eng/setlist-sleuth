import { parentPort, workerData } from 'node:worker_threads';
import { analyse } from '../arena/chart.js';

parentPort.postMessage(analyse(workerData));
