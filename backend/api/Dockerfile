# API UrbanShop (Java 21 / Spring Boot)
# Build:  docker build -t urbanshop-api .
# Rodar:  docker run --env-file .env -p 8080:8080 urbanshop-api
FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /src
COPY pom.xml .
RUN mvn -q -B dependency:go-offline
COPY src ./src
RUN mvn -q -B -DskipTests package

FROM eclipse-temurin:21-jre
WORKDIR /app
RUN useradd --create-home api
COPY --from=build /src/target/*.jar /app/api.jar
USER api
EXPOSE 8080
# Atrás do HTTPS do provedor: confia nos cabeçalhos X-Forwarded-*.
ENV SERVER_FORWARD_HEADERS_STRATEGY=framework JAVA_OPTS="-XX:MaxRAMPercentage=75"
ENTRYPOINT ["sh", "-c", "java $JAVA_OPTS -jar /app/api.jar"]
