/* A minimal <math.h> for compiling musl's cos/sin/atan2 natively: exactly what
   those files and musl's internal libm.h need. Not the host's: glibc's math.h
   declares __cos, __sin, __tan, ... with other signatures than musl's internal
   helpers of the same names, and fails the build. */
#pragma once
typedef double double_t;
typedef float float_t;
#define isnan(x) __builtin_isnan(x)
#define FP_ILOGBNAN (-1 - 0x7fffffff)
#define FP_ILOGB0 FP_ILOGBNAN
double atan(double);
double atan2(double, double);
double sin(double);
double cos(double);
double scalbn(double, int);
double fabs(double);
double floor(double);
double sqrt(double);
double rint(double);
int ilogb(double);
