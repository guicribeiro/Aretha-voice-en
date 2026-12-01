const { prepareModel } = require('../src/model');

prepareModel({ onProgress: message => process.stdout.write(message + '\n') })
  .then(directory => process.stdout.write(`English model is ready at ${directory}\n`))
  .catch(error => {
    console.error(`Runtime setup failed: ${error.message}`);
    process.exitCode = 1;
  });
