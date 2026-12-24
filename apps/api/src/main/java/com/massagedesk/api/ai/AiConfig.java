package com.massagedesk.api.ai;

import java.net.http.HttpClient;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.json.JsonMapper;

@Configuration(proxyBeanMethods = false)
@EnableConfigurationProperties(AiProperties.class)
class AiConfig {

    @Bean
    AiClient aiClient(AiProperties api, JsonMapper json) {
        return new AiClient(RestClient.builder().requestFactory(requestFactory(api)), api, json);
    }

    /** Redirects are not followed: they would carry the API key to another address. */
    static JdkClientHttpRequestFactory requestFactory(AiProperties api) {
        HttpClient httpClient = HttpClient.newBuilder()
                .connectTimeout(api.connectTimeout())
                .followRedirects(HttpClient.Redirect.NEVER)
                .build();
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(httpClient);
        factory.setReadTimeout(api.readTimeout());
        return factory;
    }
}
