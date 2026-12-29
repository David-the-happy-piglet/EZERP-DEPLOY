ARG NODE_IMAGE=node:20-alpine
FROM ${NODE_IMAGE}

# Set working directory
WORKDIR /usr/src/app

# Install OS deps (if any needed later)
RUN apk add --no-cache bash

# Copy package files and install dependencies
COPY package*.json ./
RUN npm ci --omit=dev

# Match the Windows image. Keep both existing upload mount paths usable.
COPY app.js ./
COPY EZ-ERP ./EZ-ERP
RUN mkdir -p files/orders files/items files/inventory_records && ln -s ../files EZ-ERP/files

# Expose port
EXPOSE 3000

# Define environment defaults (override in runtime)
ENV NODE_ENV=production \
    PORT=3000

# Start the server
CMD ["node", "app.js"]
