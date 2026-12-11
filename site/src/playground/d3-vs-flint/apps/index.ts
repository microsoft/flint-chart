import type { AppDef } from '../types';
import { app as storms } from './storms';
import { app as movies } from './movies';
import { app as energy } from './energy';
import { app as space } from './space';
import { app as lifeexp } from './lifeexp';
import { app as stocks } from './stocks';
import { app as cpi } from './cpi';
import { app as quakes } from './quakes';
import { app as netflix } from './netflix';
import { app as sakila } from './sakila';
import { app as neurips } from './neurips';

/** The sample apps, in the order DF's dev/samples page lists them. */
export const APPS: AppDef[] = [storms, movies, energy, space, lifeexp, stocks, cpi, quakes, netflix, sakila, neurips];
