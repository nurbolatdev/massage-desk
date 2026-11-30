package com.massagedesk.api;

import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;

/**
 * Turns on {@link org.springframework.scheduling.annotation.Scheduled} jobs on Spring Boot's
 * default single-thread scheduler.
 */
@Configuration(proxyBeanMethods = false)
@EnableScheduling
class SchedulingConfig {}
