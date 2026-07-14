ARG NODE_IMAGE=node:20-alpine
FROM ${NODE_IMAGE}

# Set working directory
WORKDIR /usr/src/app

# Install OS deps (if any needed later)
RUN apk add --no-cache bash

# Copy package files and install dependencies
COPY package*.json ./
RUN npm ci --omit=dev

# Copy source code
COPY . .

# fileStorage.js stores uploads under EZ-ERP/files.
RUN mkdir -p /usr/src/app/EZ-ERP/files/orders \
    /usr/src/app/EZ-ERP/files/items \
    /usr/src/app/EZ-ERP/files/inventory_records

# Expose port
EXPOSE 3000

# Define environment defaults (override in runtime)
ENV NODE_ENV=production \
    PORT=3000

# Start the server
CMD ["node", "app.js"]
